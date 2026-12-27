import React, { useMemo } from 'react';
import {
  FlatList,
  View,
  StyleSheet,
  type FlatListProps,
  type ListRenderItem,
} from 'react-native';
import { useLayout, MAX_CONTENT_WIDTH } from '../themes/layout';
import { SIZE } from '../themes/sizes';

// A FlatList that is one column on phones and a 2-3 column grid on tablets.
// Cards keep equal widths, the last row stays aligned (filled with blank
// cells), and content is centred up to MAX_CONTENT_WIDTH.

type Props<T> = Omit<
  FlatListProps<T>,
  'numColumns' | 'renderItem' | 'data' | 'keyExtractor'
> & {
  data: readonly T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T, index: number) => string;
  /** Most columns to use on tablets (default 3). */
  maxColumns?: number;
  /** Gap between columns on tablets. */
  columnGap?: number;
};

type Cell<T> = { filler: true; key: string } | { filler: false; item: T };

function GridFlatList<T>({
  data,
  renderItem,
  keyExtractor,
  maxColumns = 3,
  columnGap = SIZE(12),
  contentContainerStyle,
  ...rest
}: Props<T>) {
  const { gridColumns } = useLayout();
  const cols = Math.min(gridColumns, maxColumns);

  const cells = useMemo<Cell<T>[]>(() => {
    const out: Cell<T>[] = data.map(item => ({ filler: false, item }));
    if (cols > 1) {
      const rem = out.length % cols;
      for (let i = 0; rem && i < cols - rem; i++)
        out.push({ filler: true, key: `__filler-${i}` });
    }
    return out;
  }, [data, cols]);

  if (cols === 1) {
    return (
      <FlatList
        {...rest}
        data={data}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        contentContainerStyle={contentContainerStyle}
      />
    );
  }

  return (
    <FlatList
      {...(rest as Omit<FlatListProps<Cell<T>>, 'data' | 'renderItem'>)}
      // numColumns can't change on the fly: remount when it does
      key={`grid-${cols}`}
      numColumns={cols}
      data={cells}
      keyExtractor={(c, i) => (c.filler ? c.key : keyExtractor(c.item, i))}
      columnWrapperStyle={{ gap: columnGap }}
      contentContainerStyle={[contentContainerStyle, styles.wide]}
      renderItem={info =>
        info.item.filler ? (
          <View style={styles.cell} />
        ) : (
          <View style={styles.cell}>
            {renderItem({
              ...info,
              item: info.item.item,
            } as Parameters<ListRenderItem<T>>[0])}
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  wide: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  cell: { flex: 1 },
});

export default GridFlatList;
