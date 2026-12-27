import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppContext } from '../../context/AppContext';
import { getLeaves, parseApiError } from '../../services/api';
import type { Leave, LeaveStatus, Pagination } from '../../services/types';
import LeaveCard from '../../components/leaves/LeaveCard';
import { useLeaveActions } from '../../components/leaves/useLeaveActions';
import { Centered, EmptyState, ErrorBanner } from '../../components/ui';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { SearchIcon } from '../../assets/icons';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';

const TABS: Array<{ value: LeaveStatus | ''; label: string }> = [
  { value: 'Pending', label: 'Pending' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: '', label: 'All' },
];

const PAGE_SIZE = 20;

const LeavesScreen: React.FC = () => {
  const { activeContext } = useAppContext();
  const isManager = activeContext?.role !== 'doctor';

  const [status, setStatus] = useState<LeaveStatus | ''>('Pending');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Leave[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(
    async (page: number, mode: 'initial' | 'refresh' | 'more') => {
      const id = ++requestId.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      setError('');
      try {
        const res = await getLeaves({
          ...(status ? { status } : {}),
          ...(search ? { search } : {}),
          page,
          limit: PAGE_SIZE,
        });
        if (id !== requestId.current) return;
        setItems(prev =>
          page === 1 ? res.data ?? [] : [...prev, ...(res.data ?? [])],
        );
        setPagination(res.pagination ?? null);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(parseApiError(err).message);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [status, search],
  );

  useEffect(() => {
    load(1, 'initial');
  }, [load]);

  const refresh = useCallback(() => load(1, 'refresh'), [load]);
  const { run, openApply, busyId, modals } = useLeaveActions(refresh);

  const loadMore = () => {
    if (!pagination?.hasNextPage || loadingMore || loading) return;
    load(pagination.currentPage + 1, 'more');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <View style={styles.top}>
        {isManager && (
          <View style={styles.searchBox}>
            <SearchIcon
              width={SIZE(16)}
              height={SIZE(16)}
              stroke={colors.textMuted}
            />
            <TextInput
              allowFontScaling={false}
              style={styles.searchInput}
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search doctor"
              placeholderTextColor={colors.placeholder}
              autoCorrect={false}
            />
          </View>
        )}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {TABS.map(t => {
            const active = t.value === status;
            return (
              <TouchableOpacity
                key={t.label}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setStatus(t.value)}
                activeOpacity={0.75}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.tabText, active && styles.tabTextActive]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading && items.length === 0 ? (
        <Centered />
      ) : (
        <FlatList
          data={items}
          keyExtractor={l => l.id}
          renderItem={({ item }) => (
            <LeaveCard
              leave={item}
              role={activeContext?.role}
              busy={busyId === item.id}
              onAction={run}
            />
          )}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            error ? (
              <View style={styles.errorWrap}>
                <ErrorBanner message={error} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState
              title="No leave requests"
              subtitle={
                status
                  ? `Nothing ${status.toLowerCase()} right now.`
                  : 'Leave requests will show here.'
              }
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={colors.primary} style={styles.footer} />
            ) : undefined
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}

      <TouchableOpacity
        style={styles.fab}
        onPress={openApply}
        activeOpacity={0.85}
      >
        <Text allowFontScaling={false} style={styles.fabText}>
          + Apply leave
        </Text>
      </TouchableOpacity>

      {modals}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.pageBg },
  top: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
    paddingTop: SIZE(8),
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(8),
    marginHorizontal: SIZE(16),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
  },
  searchInput: {
    flex: 1,
    minHeight: SIZE(40),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  tabs: {
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(10),
    gap: SIZE(8),
  },
  tab: {
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(14),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  tabTextActive: { color: colors.white, fontFamily: fonts.semiBold },
  list: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    paddingBottom: SIZE(100),
    flexGrow: 1,
  },
  errorWrap: { marginBottom: SIZE(12) },
  footer: { marginVertical: SIZE(20) },
  fab: {
    position: 'absolute',
    right: SIZE(16),
    bottom: SIZE(24),
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: SIZE(14),
    paddingHorizontal: SIZE(20),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
  fabText: { color: colors.white, fontSize: SIZE(14), fontFamily: fonts.bold },
});

export default LeavesScreen;
