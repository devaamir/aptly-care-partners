import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  FieldError,
  InfoBanner,
  Label,
  Sheet,
  uiStyles,
} from '../ui';
import { useFeatures } from '../../context/FeaturesContext';
import { updateAppointmentStatus, parseApiError } from '../../services/api';
import type {
  CancelReason,
  KeepType,
  PaymentMethod,
  UpdateStatusOptions,
} from '../../services/types';
import {
  CANCEL_REASONS,
  PAYMENT_METHODS,
  formatMoney,
  getPaymentStatus,
} from '../../utils/format';
import type { TokenRef } from './types';

interface Props {
  token: TokenRef | null;
  visible: boolean;
  onClose: () => void;
  /** Called after the token is cancelled. */
  onCancelled: () => void;
  /** Called when the server says the token no longer exists. */
  onGone?: () => void;
}

type MoneyChoice = 'refund' | 'carry' | 'other';

const CancelTokenSheet: React.FC<Props> = ({
  token,
  visible,
  onClose,
  onCancelled,
  onGone,
}) => {
  const { isOn, canMarkPayments } = useFeatures();
  const [reason, setReason] = useState<CancelReason>('patient_request');
  const [money, setMoney] = useState<MoneyChoice | null>(null);
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const isPaid = !!token && getPaymentStatus(token) === 'paid';
  // The money decision only applies when the user's role can mark payments.
  const askMoney = isPaid && canMarkPayments;
  const refundsOn = isOn('payments.refunds');
  const creditsOn = isOn('payments.credits');

  useEffect(() => {
    if (visible) {
      setReason('patient_request');
      setMoney(refundsOn ? 'refund' : null);
      setRefundMethod((token?.paymentMethod as PaymentMethod) || 'cash');
      setNote('');
      setError('');
      setFieldErrors({});
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const moneyOptions: Array<{ value: MoneyChoice; label: string }> = [];
  if (refundsOn) moneyOptions.push({ value: 'refund', label: 'Refund' });
  if (creditsOn) moneyOptions.push({ value: 'carry', label: 'Carry to next visit' });
  moneyOptions.push({ value: 'other', label: 'Keep (other reason)' });

  const submit = async () => {
    if (!token) return;
    const options: UpdateStatusOptions = { cancelReason: reason };
    if (askMoney) {
      if (!money) {
        setError('Choose what happens to the payment.');
        return;
      }
      if (money === 'other' && !note.trim()) {
        setFieldErrors({ paymentActionNote: 'Add a reason for keeping the payment.' });
        return;
      }
      if (money === 'refund') {
        options.paymentAction = 'refund';
        options.refundMethod = refundMethod;
      } else {
        options.paymentAction = 'keep';
        options.keepType = money as KeepType;
      }
      if (note.trim()) options.paymentActionNote = note.trim();
    }

    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      await updateAppointmentStatus(token.id, 'cancelled', options);
      onCancelled();
    } catch (err) {
      // If the payment part fails the token is not cancelled: show the
      // message and let the user change their choice.
      const e = parseApiError(err);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
      if (e.status === 404) onGone?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={token ? `Cancel token #${token.tokenNumber}` : 'Cancel token'}
      subtitle={token?.patient.name}
      footer={
        <>
          <ActionButton label="Keep token" variant="outline" onPress={onClose} />
          <ActionButton label="Cancel token" variant="danger" onPress={submit} loading={saving} />
        </>
      }
    >
      <ErrorBanner message={error} />

      <Label>Reason</Label>
      <Chips options={CANCEL_REASONS} value={reason} onChange={setReason} />
      <FieldError message={fieldErrors.cancelReason} />

      {askMoney && (
        <>
          <InfoBanner
            tone="warning"
            message={`This token is paid (${formatMoney(token?.paymentAmount)}). Choose what happens to the money.`}
          />
          <Label>Payment</Label>
          <Chips options={moneyOptions} value={money} onChange={setMoney} />

          {money === 'refund' && (
            <>
              <Label>Refund method</Label>
              <Chips options={PAYMENT_METHODS} value={refundMethod} onChange={setRefundMethod} />
            </>
          )}

          {money === 'carry' && (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              The money becomes credit for the patient's next visit.
            </Text>
          )}

          <Field
            label={money === 'other' ? 'Reason for keeping' : 'Note'}
            optional={money !== 'other'}
            value={note}
            onChangeText={setNote}
            placeholder={money === 'other' ? 'Why is the clinic keeping it?' : 'Add a note'}
            multiline
            maxLength={200}
            error={fieldErrors.paymentActionNote || fieldErrors.refundMethod || fieldErrors.keepType}
          />
        </>
      )}

      {isPaid && !canMarkPayments && (
        <InfoBanner message="This token is paid. Someone who can mark payments will decide about the money." />
      )}
    </Sheet>
  );
};

export default CancelTokenSheet;
