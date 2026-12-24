import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import LeaveFormSheet from './LeaveFormSheet';
import type { LeaveAction } from './LeaveCard';
import { Field } from '../ui';
import ConfirmDialog, { Bold } from '../ConfirmDialog';
import { formatDisplayDate } from '../../utils/format';
import {
  approveLeave,
  cancelLeave,
  deleteLeave,
  parseApiError,
  rejectLeave,
} from '../../services/api';
import type { Leave } from '../../services/types';

/**
 * Leave actions shared by the Leave screen and the doctor profile.
 * Render `modals` once; call `run(action, leave)` from a card and
 * `openApply()` for a new leave.
 */
export const useLeaveActions = (
  onChanged: () => void,
  fixedDoctorId?: string,
) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Leave | null>(null);
  const [rejecting, setRejecting] = useState<Leave | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  // Cancel / Delete confirmation (web wording)
  const [confirm, setConfirm] = useState<{
    kind: 'cancel' | 'delete';
    leave: Leave;
  } | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const showError = (err: unknown) => {
    const e = parseApiError(err);
    Alert.alert('Could not update leave', e.message);
    // 404: the record no longer exists, so refresh the list.
    if (e.status === 404) onChanged();
  };

  const call = async (leave: Leave, fn: () => Promise<unknown>) => {
    setBusyId(leave.id);
    try {
      await fn();
      onChanged();
    } catch (err) {
      showError(err);
    } finally {
      setBusyId(null);
    }
  };

  const run = (action: LeaveAction, leave: Leave) => {
    switch (action) {
      case 'approve':
        return call(leave, () => approveLeave(leave.id));
      case 'reject':
        setRejectReason('');
        setDialogError('');
        setRejecting(leave);
        return;
      case 'edit':
        setEditing(leave);
        setFormOpen(true);
        return;
      case 'cancel':
      case 'delete':
        setDialogError('');
        setConfirm({ kind: action, leave });
        return;
    }
  };

  // Runs a dialog's action; a 404 means the leave is already gone, so close
  // and refresh instead of showing an error.
  const runDialog = async (fn: () => Promise<unknown>, close: () => void) => {
    setDialogBusy(true);
    setDialogError('');
    try {
      await fn();
      close();
      onChanged();
    } catch (err) {
      const e = parseApiError(err);
      if (e.status === 404) {
        close();
        onChanged();
      } else {
        setDialogError(e.message);
      }
    } finally {
      setDialogBusy(false);
    }
  };

  const submitReject = () => {
    if (!rejecting) return;
    const leave = rejecting;
    return runDialog(
      () => rejectLeave(leave.id, rejectReason.trim() || undefined),
      () => setRejecting(null),
    );
  };

  const submitConfirm = () => {
    if (!confirm) return;
    const { kind, leave } = confirm;
    return runDialog(
      () => (kind === 'cancel' ? cancelLeave(leave.id) : deleteLeave(leave.id)),
      () => setConfirm(null),
    );
  };

  const who = (l: Leave) => l.doctor?.name ?? 'this doctor';
  const range = (l: Leave) => (
    <>
      <Bold>{formatDisplayDate(l.startDate)}</Bold> to{' '}
      <Bold>{formatDisplayDate(l.endDate)}</Bold>
    </>
  );

  const openApply = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const modals = (
    <>
      <LeaveFormSheet
        visible={formOpen}
        leave={editing}
        doctorId={fixedDoctorId}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          onChanged();
        }}
      />
      <ConfirmDialog
        visible={!!rejecting}
        danger
        title="Reject Leave"
        message={
          rejecting ? (
            <>
              Are you sure you want to reject the leave request for{' '}
              <Bold>{who(rejecting)}</Bold>?
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Reject Leave"
        busyLabel="Rejecting…"
        busy={dialogBusy}
        error={dialogError}
        onCancel={() => setRejecting(null)}
        onConfirm={submitReject}
      >
        <View style={st.reasonWrap}>
          <Field
            label="Reason"
            optional
            value={rejectReason}
            onChangeText={setRejectReason}
            placeholder="Tell the doctor why"
            multiline
            maxLength={500}
          />
        </View>
      </ConfirmDialog>
      <ConfirmDialog
        visible={!!confirm}
        danger
        title={confirm?.kind === 'delete' ? 'Delete Leave' : 'Cancel Leave'}
        message={
          confirm ? (
            confirm.kind === 'delete' ? (
              <>
                Are you sure you want to permanently delete the leave request
                for <Bold>{who(confirm.leave)}</Bold> from{' '}
                {range(confirm.leave)}? This action cannot be undone.
              </>
            ) : (
              <>
                Are you sure you want to cancel the leave for{' '}
                <Bold>{who(confirm.leave)}</Bold> from {range(confirm.leave)}?
                This action will update the leave status and notify the relevant
                parties.
              </>
            )
          ) : (
            ''
          )
        }
        cancelLabel="Keep Leave"
        confirmLabel={
          confirm?.kind === 'delete' ? 'Delete Leave' : 'Cancel Leave'
        }
        busyLabel={confirm?.kind === 'delete' ? 'Deleting…' : 'Cancelling…'}
        busy={dialogBusy}
        error={dialogError}
        onCancel={() => setConfirm(null)}
        onConfirm={submitConfirm}
      />
    </>
  );

  return { run, openApply, busyId, modals };
};

const st = StyleSheet.create({
  reasonWrap: { alignSelf: 'stretch', marginTop: 12 },
});
