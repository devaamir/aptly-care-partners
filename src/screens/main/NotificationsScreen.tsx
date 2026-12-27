import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AppNotification } from '../../services/types';
import {
  loadInbox,
  markAllInboxRead,
  markInboxRead,
  subscribeInbox,
} from '../../services/notificationInbox';
import { colors, fonts, radius } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { NotificationIcon } from '../../assets/icons';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';

type Filter = 'all' | 'unread';

// Icon tint per push type (types match aptly-server/src/utils/pushHelper.js)
const TYPE_STYLES: Record<string, { bg: string; fg: string }> = {
  APPOINTMENT_BOOKED: { bg: '#EAF3FF', fg: colors.primary },
  APPOINTMENT_CANCELLED: { bg: '#FEF3F2', fg: '#D92D20' },
  LEAVE: { bg: '#FFFAEB', fg: '#B54708' },
};
const DEFAULT_TYPE_STYLE = { bg: '#F2F4F7', fg: '#475467' };

const formatRelativeTime = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const NotificationsScreen: React.FC = () => {
  // The backend has no notifications list API yet, so this shows the pushes
  // this phone has received (saved by notificationInbox).
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  useEffect(() => {
    loadInbox().then(setNotifications);
    return subscribeInbox(setNotifications);
  }, []);
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const unreadCount = notifications.filter(n => !n.read).length;
  const visible = useMemo(
    () =>
      filter === 'unread' ? notifications.filter(n => !n.read) : notifications,
    [notifications, filter],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    // Pushes that arrived while the app was in the background are on disk
    setNotifications(await loadInbox());
    setRefreshing(false);
  };

  const markAllRead = () => markAllInboxRead();

  const markRead = (id: string) => markInboxRead(id);

  const renderItem = ({ item }: { item: AppNotification }) => {
    const tint = TYPE_STYLES[item.type] ?? DEFAULT_TYPE_STYLE;
    return (
      <TouchableOpacity
        style={[styles.item, !item.read && styles.itemUnread]}
        activeOpacity={0.7}
        onPress={() => markRead(item.id)}
      >
        <View style={[styles.itemIcon, { backgroundColor: tint.bg }]}>
          <NotificationIcon
            width={SIZE(18)}
            height={SIZE(18)}
            color={tint.fg}
          />
        </View>
        <View style={styles.itemBody}>
          <View style={styles.itemTitleRow}>
            <Text
              allowFontScaling={false}
              style={[styles.itemTitle, !item.read && styles.itemTitleUnread]}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <Text allowFontScaling={false} style={styles.itemTime}>
              {formatRelativeTime(item.createdAt)}
            </Text>
          </View>
          <Text
            allowFontScaling={false}
            style={styles.itemText}
            numberOfLines={2}
          >
            {item.body}
          </Text>
        </View>
        {!item.read && <View style={styles.unreadDot} />}
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => (
    <View style={styles.empty}>
      <View style={styles.emptyCircle}>
        <NotificationIcon
          width={SIZE(30)}
          height={SIZE(30)}
          color={colors.textMuted}
        />
      </View>
      <Text allowFontScaling={false} style={styles.emptyTitle}>
        {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
      </Text>
      <Text allowFontScaling={false} style={styles.emptySubtitle}>
        {filter === 'unread'
          ? "You've read all your notifications."
          : 'New bookings and updates for your clinic will show up here.'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      {/* Filter + mark all read */}
      <View style={styles.toolbar}>
        <View style={styles.chips}>
          {(['all', 'unread'] as Filter[]).map(f => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilter(f)}
                activeOpacity={0.8}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {f === 'all'
                    ? 'All'
                    : `Unread${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity onPress={markAllRead} activeOpacity={0.7}>
            <Text allowFontScaling={false} style={styles.markAll}>
              Mark all as read
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={visible}
        keyExtractor={n => n.id}
        renderItem={renderItem}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={[
          styles.list,
          visible.length === 0 && styles.listEmpty,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      />
    </SafeAreaView>
  );
};

export default NotificationsScreen;

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.pageBg,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(12),
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  chips: {
    flexDirection: 'row',
    gap: SIZE(8),
  },
  chip: {
    paddingVertical: SIZE(6),
    paddingHorizontal: SIZE(14),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.primary,
  },
  markAll: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  list: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    gap: SIZE(8),
  },
  listEmpty: {
    flexGrow: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(12),
    padding: SIZE(14),
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  itemUnread: {
    backgroundColor: '#F5F9FF',
    borderColor: '#D6E6FF',
  },
  itemIcon: {
    width: SIZE(38),
    height: SIZE(38),
    borderRadius: SIZE(19),
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
  },
  itemTitle: {
    flex: 1,
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  itemTitleUnread: {
    fontFamily: fonts.bold,
  },
  itemTime: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
  },
  itemText: {
    marginTop: SIZE(3),
    fontSize: SIZE(13),
    lineHeight: SIZE(18),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  unreadDot: {
    width: SIZE(8),
    height: SIZE(8),
    borderRadius: SIZE(4),
    backgroundColor: colors.primary,
    marginTop: SIZE(6),
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SIZE(32),
    paddingBottom: SIZE(60),
  },
  emptyCircle: {
    width: SIZE(72),
    height: SIZE(72),
    borderRadius: SIZE(36),
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#EAECF0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(16),
  },
  emptyTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  emptySubtitle: {
    marginTop: SIZE(6),
    fontSize: SIZE(13),
    lineHeight: SIZE(19),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
