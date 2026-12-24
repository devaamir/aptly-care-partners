// Same palette as the web queue table's status badges.
export const getStatusPill = (status: string) => {
  switch (status) {
    case 'done':
      return { label: 'Completed', bg: '#ECFDF3', text: '#027A48' };
    case 'ongoing':
      return { label: 'Current', bg: '#EFF8FF', text: '#175CD3' };
    case 'skipped':
      return { label: 'Skipped', bg: '#FFFAEB', text: '#B54708' };
    case 'cancelled':
      return { label: 'Cancelled', bg: '#FEF3F2', text: '#B42318' };
    default:
      return { label: 'Waiting', bg: '#F2F4F7', text: '#475467' };
  }
};

export const getLeaveStatusPill = (status: string) => {
  switch (status) {
    case 'Approved':
      return { label: 'Approved', bg: '#ECFDF3', text: '#027A48' };
    case 'Rejected':
      return { label: 'Rejected', bg: '#FEF3F2', text: '#B42318' };
    case 'Cancelled':
      return { label: 'Cancelled', bg: '#F2F4F7', text: '#475467' };
    default:
      return { label: 'Pending', bg: '#FFFAEB', text: '#B54708' };
  }
};
