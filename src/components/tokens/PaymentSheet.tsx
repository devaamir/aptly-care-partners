import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import {
  ActionButton,
  Chips,
  ErrorBanner,
  Field,
  InfoBanner,
  Label,
  Pill,
  Sheet,
  uiStyles,
} from '../ui';
import { useFeatures } from '../../context/FeaturesContext';
import {
  getPatientCredits,
  parseApiError,
  updateAppointmentFee,
  updateAppointmentPayment,
  updateFollowUpFee,
} from '../../services/api';
import { useFeeEditPermission } from '../../hooks/useFeeEditPermission';
import type {
  KeepType,
  PaymentCredit,
  PaymentInfo,
  PaymentMethod,
  UpdatePaymentRequest,
} from '../../services/types';
import {
  FEE_REASON_MAX,
  PAYMENT_METHODS,
  linkId,
  parseFee,
  formatDisplayDate,
  formatMoney,
  getPaymentStatus,
  paymentBadge,
  paymentMethodLabel,
} from '../../utils/format';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import type { TokenRef } from './types';

interface Props {
  token: TokenRef | null;
  visible: boolean;
  onClose: () => void;
  /** Called with the new payment fields after a successful change. */
  onUpdated: (payment: PaymentInfo) => void;
  onGone?: () => void;
}

type Mode = 'view' | 'pay' | 'credit' | 'refund' | 'keep' | 'fee';

const PaymentSheet: React.FC<Props> = ({ token, visible, onClose, onUpdated, onGone }) => {
  const { isOn, canMarkPayments } = useFeatures();
  const [payment, setPayment] = useState<PaymentInfo>({});
  const [mode, setMode] = useState<Mode>('view');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [keepType, setKeepType] = useState<KeepType>('carry');
  const [credits, setCredits] = useState<PaymentCredit[] | null>(null);
  const [creditFrom, setCreditFrom] = useState<string | null>(null);
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { canEditFee, refresh: refreshFeeEdit } = useFeeEditPermission();
  const [feeInput, setFeeInput] = useState('');

  useEffect(() => {
    if (visible && token) {
      setPayment(token);
      setMode('view');
      setError('');
      setFieldErrors({});
      setCredits(null);
      setCreditFrom(null);
    }
  }, [visible, token?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = getPaymentStatus(payment);
  const isCancelled = token?.tokenStatus === 'cancelled';
  const isFollowUpToken = !!linkId(token?.followUpOf);
  const currentFee = isFollowUpToken
    ? payment.followUpFee ?? null
    : payment.consultationFee ?? payment.paymentAmount ?? null;
  const parsedFee = parseFee(feeInput);
  const refundsOn = isOn('payments.refunds');
  const creditsOn = isOn('payments.credits');
  const badge = paymentBadge(payment);

  const startMode = (m: Mode) => {
    setMode(m);
    setNote('');
    setError('');
    setFieldErrors({});
    setMethod(m === 'refund' ? payment.paymentMethod || 'cash' : 'cash');
    if (m === 'fee') setFeeInput(currentFee != null ? String(currentFee) : '');
    if (m === 'credit' && token?.patient.id && credits === null) {
      setLoadingCredits(true);
      getPatientCredits(token.patient.id)
        .then(res => {
          const list = (res.data?.credits ?? []).filter(
            c => c.appointmentId !== token.id && c.creditRemaining > 0,
          );
          setCredits(list);
          if (list.length > 0) setCreditFrom(list[0].appointmentId);
        })
        .catch(err => {
          setCredits([]);
          setError(parseApiError(err).message);
        })
        .finally(() => setLoadingCredits(false));
    }
  };

  const send = async (body: UpdatePaymentRequest) => {
    if (!token) return;
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const res = await updateAppointmentPayment(token.id, body);
      const next = { ...payment, ...res.data };
      setPayment(next);
      setMode('view');
      onUpdated(next);
    } catch (err) {
      const e = parseApiError(err);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
      if (e.status === 404) onGone?.();
    } finally {
      setSaving(false);
    }
  };

  const saveFee = async () => {
    if (!token || parsedFee == null) {
      setFieldErrors({ fee: 'Whole amount from ₹0 to ₹1,00,000' });
      return;
    }
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const reason = note.trim() || undefined;
      const res = isFollowUpToken
        ? await updateFollowUpFee(token.id, parsedFee, reason)
        : await updateAppointmentFee(token.id, parsedFee, reason);
      const next = { ...payment, ...res.data };
      setPayment(next);
      setMode('view');
      onUpdated(next);
    } catch (err) {
      const e = parseApiError(err);
      setError(e.message);
      setFieldErrors(e.fieldErrors);
      if (e.code === 'FEE_EDIT_NOT_ALLOWED') {
        setMode('view');
        refreshFeeEdit();
      }
      if (e.status === 404) onGone?.();
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    switch (mode) {
      case 'fee':
        return saveFee();
      case 'pay':
        return send({
          paymentStatus: 'paid',
          paymentMethod: method,
          ...(note.trim() ? { paymentNote: note.trim() } : {}),
        });
      case 'credit':
        if (!creditFrom) {
          setError('Choose a credit to use.');
          return;
        }
        return send({ paymentStatus: 'paid', useCreditFrom: creditFrom, paymentMethod: method });
      case 'refund':
        return send({
          paymentStatus: 'refunded',
          refundMethod: method,
          ...(note.trim() ? { refundNote: note.trim() } : {}),
        });
      case 'keep':
        if (keepType === 'other' && !note.trim()) {
          setFieldErrors({ keptReason: 'Add a reason for keeping the payment.' });
          return;
        }
        return send({
          keep: true,
          keepType,
          ...(note.trim() ? { keptReason: note.trim() } : {}),
        });
    }
  };

  const confirmLabel: Record<Mode, string> = {
    view: '',
    pay: 'Mark paid',
    credit: 'Pay with credit',
    refund: 'Refund',
    keep: 'Keep payment',
    fee: 'Save fee',
  };

  // Actions available from the summary view.
  const actions: Array<{ mode: Mode | 'unpaid' | 'undo'; label: string; variant?: 'danger' | 'outline' | 'secondary' }> = [];
  if (canMarkPayments) {
    if (status === 'unpaid' && !isCancelled) {
      actions.push({ mode: 'pay', label: 'Mark paid', variant: 'secondary' });
      if (canEditFee) actions.push({ mode: 'fee', label: 'Change fee for this visit', variant: 'outline' });
      if (creditsOn && token?.patient.id) actions.push({ mode: 'credit', label: 'Use carried credit', variant: 'outline' });
    }
    if (status === 'paid') {
      if (refundsOn) actions.push({ mode: 'refund', label: 'Refund', variant: 'outline' });
      if (isCancelled) actions.push({ mode: 'keep', label: 'Keep the money', variant: 'outline' });
      if (!isCancelled) actions.push({ mode: 'unpaid', label: 'Mark unpaid (fix a mistake)', variant: 'outline' });
    }
    if (status === 'refunded' && refundsOn) {
      actions.push({ mode: 'undo', label: 'Undo refund', variant: 'outline' });
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={token ? `Payment · token #${token.tokenNumber}` : 'Payment'}
      subtitle={token?.patient.name}
      footer={
        mode !== 'view' ? (
          <>
            <ActionButton label="Back" variant="outline" onPress={() => setMode('view')} />
            <ActionButton
              label={confirmLabel[mode]}
              variant={mode === 'refund' ? 'danger' : 'primary'}
              onPress={submit}
              loading={saving}
              disabled={mode === 'credit' && (loadingCredits || !credits?.length)}
            />
          </>
        ) : undefined
      }
    >
      <ErrorBanner message={error} />

      {/* Summary */}
      <View style={uiStyles.card}>
        <View style={uiStyles.rowBetween}>
          <Text allowFontScaling={false} style={styles.amount}>
            {formatMoney(payment.paymentAmount)}
          </Text>
          <Pill {...badge} />
        </View>
        {status === 'paid' && (
          <Text allowFontScaling={false} style={[uiStyles.muted, styles.line]}>
            {paymentMethodLabel(payment.paymentMethod)}
            {payment.paidAt ? ` · ${formatDisplayDate(payment.paidAt)}` : ''}
            {payment.paidBy?.name ? ` · by ${payment.paidBy.name}` : ''}
          </Text>
        )}
        {payment.paymentNote ? (
          <Text allowFontScaling={false} style={[uiStyles.muted, styles.line]}>
            Note: {payment.paymentNote}
          </Text>
        ) : null}
        {payment.creditRemaining != null && payment.creditRemaining > 0 ? (
          <Text allowFontScaling={false} style={[uiStyles.muted, styles.line]}>
            Credit left for next visit: {formatMoney(payment.creditRemaining)}
          </Text>
        ) : null}
        {payment.feeReason === 'override' || payment.followUpFeeReason === 'override' ? (
          <Text allowFontScaling={false} style={[uiStyles.muted, styles.line]}>
            Fee changed for this visit
            {payment.feeOverriddenBy?.name ? ` by ${payment.feeOverriddenBy.name}` : ''}
            {payment.feeOverrideReason || payment.followUpFeeOverrideReason
              ? ` · ${payment.feeOverrideReason || payment.followUpFeeOverrideReason}`
              : ''}
          </Text>
        ) : null}
        {payment.followUpFee != null ? (
          <Text allowFontScaling={false} style={[uiStyles.muted, styles.line]}>
            Follow-up fee: {payment.followUpFee === 0 ? 'Free' : formatMoney(payment.followUpFee)}
          </Text>
        ) : null}
      </View>

      {payment.refundPending ? (
        <InfoBanner tone="warning" message="This token was cancelled after payment. A refund is due." />
      ) : null}

      {mode === 'view' && (
        <>
          {!canMarkPayments && (
            <InfoBanner message="Your role can't mark payments at this clinic." />
          )}
          {actions.map(a => (
            <ActionButton
              key={a.mode}
              label={a.label}
              variant={a.variant}
              loading={saving && (a.mode === 'unpaid' || a.mode === 'undo')}
              onPress={() => {
                if (a.mode === 'unpaid') send({ paymentStatus: 'unpaid' });
                else if (a.mode === 'undo') send({ paymentStatus: 'paid', undoRefund: true });
                else startMode(a.mode);
              }}
              style={styles.actionBtn}
            />
          ))}
        </>
      )}

      {(mode === 'pay' || mode === 'refund') && (
        <>
          <Label>{mode === 'pay' ? 'Payment method' : 'Refund method'}</Label>
          <Chips options={PAYMENT_METHODS} value={method} onChange={setMethod} />
          <Field
            label="Note"
            optional
            value={note}
            onChangeText={setNote}
            placeholder="Add a note"
            multiline
            maxLength={200}
            error={fieldErrors.paymentNote || fieldErrors.refundNote || fieldErrors.paymentMethod || fieldErrors.refundMethod}
          />
        </>
      )}

      {mode === 'fee' && (
        <>
          <Field
            label={isFollowUpToken ? 'Follow-up fee (₹)' : 'Fee (₹)'}
            value={feeInput}
            onChangeText={setFeeInput}
            keyboardType="number-pad"
            error={fieldErrors.fee || (feeInput.trim() && parsedFee == null ? 'Whole amount from ₹0 to ₹1,00,000' : undefined)}
          />
          <Field
            label="Reason"
            optional
            value={note}
            onChangeText={setNote}
            maxLength={FEE_REASON_MAX}
            placeholder="e.g. Staff family"
            error={fieldErrors.reason}
          />
          <Text allowFontScaling={false} style={uiStyles.muted}>
            {isFollowUpToken
              ? "For this follow-up only. Enter 0 to make it free. The clinic's follow-up rules don't change."
              : "For this visit only. The doctor's usual fee doesn't change."}
          </Text>
        </>
      )}

      {mode === 'credit' && (
        <>
          <Label>Carried credit</Label>
          {loadingCredits ? (
            <ActivityIndicator color={colors.primary} />
          ) : !credits?.length ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              This patient has no open credit.
            </Text>
          ) : (
            credits.map(c => {
              const active = c.appointmentId === creditFrom;
              return (
                <TouchableOpacity
                  key={c.appointmentId}
                  style={[uiStyles.card, active && styles.creditActive]}
                  onPress={() => setCreditFrom(c.appointmentId)}
                  activeOpacity={0.8}
                >
                  <View style={uiStyles.rowBetween}>
                    <Text allowFontScaling={false} style={uiStyles.body}>
                      Token #{c.tokenNumber} · {formatDisplayDate(c.appointmentDate)}
                    </Text>
                    <Text allowFontScaling={false} style={styles.creditAmount}>
                      {formatMoney(c.creditRemaining)}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
          <Label>Method for any extra amount</Label>
          <Chips options={PAYMENT_METHODS} value={method} onChange={setMethod} />
        </>
      )}

      {mode === 'keep' && (
        <>
          <Label>Keep as</Label>
          <Chips
            options={[
              ...(creditsOn ? [{ value: 'carry' as KeepType, label: 'Credit for next visit' }] : []),
              { value: 'other' as KeepType, label: 'Other reason' },
            ]}
            value={keepType}
            onChange={setKeepType}
          />
          <Field
            label={keepType === 'other' ? 'Reason' : 'Note'}
            optional={keepType !== 'other'}
            value={note}
            onChangeText={setNote}
            placeholder={keepType === 'other' ? 'Why is the clinic keeping it?' : 'Add a note'}
            multiline
            maxLength={200}
            error={fieldErrors.keptReason || fieldErrors.keepType}
          />
        </>
      )}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  amount: { fontSize: SIZE(22), fontFamily: fonts.bold, color: colors.textPrimary },
  line: { marginTop: SIZE(4) },
  actionBtn: { flex: 0 },
  creditActive: { borderColor: colors.primary, backgroundColor: '#F5F9FF' },
  creditAmount: { fontSize: SIZE(14), fontFamily: fonts.bold, color: '#027A48' },
});

export default PaymentSheet;
