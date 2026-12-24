// 3-column photo grid with press-and-hold drag to reorder (like the web's drag).
// Hold a photo ~¼ s, it lifts; drag it over another spot and the others slide
// aside; let go to drop. A quick tap still opens the photo.
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SIZE } from '../../themes/sizes';

const COLS = 3;
const GAP = SIZE(8);

interface Props<T> {
  items: T[];
  keyOf: (item: T) => string;
  /** The photo itself (dragged, tapped) */
  renderImage: (item: T, index: number) => React.ReactNode;
  /** Badges and buttons drawn on top (move with the tile, not draggable) */
  renderOverlay?: (item: T, index: number) => React.ReactNode;
  onPress: (index: number) => void;
  onMove: (from: number, to: number) => void;
  canDrag: boolean;
  /** One extra tile after the photos (the upload in progress) */
  extra?: React.ReactNode;
}

const posOf = (i: number, size: number) => ({
  x: (i % COLS) * (size + GAP),
  y: Math.floor(i / COLS) * (size + GAP),
});

// Where a tile shows while another one is being dragged over the grid
const shownAt = (i: number, from: number | null, to: number | null) => {
  if (from === null || to === null || i === from) return i;
  if (from < to && i > from && i <= to) return i - 1;
  if (from > to && i >= to && i < from) return i + 1;
  return i;
};

interface TileProps {
  index: number;
  count: number;
  size: number;
  shown: number;
  dragging: boolean;
  canDrag: boolean;
  onStart: (i: number) => void;
  onHover: (to: number) => void;
  onDrop: (from: number, to: number) => void;
  onPress: (i: number) => void;
  image: React.ReactNode;
  overlay?: React.ReactNode;
}

const Tile: React.FC<TileProps> = ({
  index,
  count,
  size,
  shown,
  dragging,
  canDrag,
  onStart,
  onHover,
  onDrop,
  onPress,
  image,
  overlay,
}) => {
  const target = posOf(shown, size);
  const x = useSharedValue(target.x);
  const y = useSharedValue(target.y);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const lift = useSharedValue(0);
  const last = useSharedValue(index);

  // Slide to its spot whenever the order (or the hover) changes
  useEffect(() => {
    if (dragging) return;
    x.value = withTiming(target.x, { duration: 180 });
    y.value = withTiming(target.y, { duration: 180 });
  }, [target.x, target.y, dragging, x, y]);

  const step = size + GAP;
  const rows = Math.max(1, Math.ceil(count / COLS));

  const pan = Gesture.Pan()
    .enabled(canDrag)
    .activateAfterLongPress(250)
    .onStart(() => {
      lift.value = withTiming(1, { duration: 120 });
      last.value = index;
      scheduleOnRN(onStart, index);
    })
    .onUpdate(e => {
      tx.value = e.translationX;
      ty.value = e.translationY;
      const cx = x.value + tx.value + size / 2;
      const cy = y.value + ty.value + size / 2;
      const col = Math.min(COLS - 1, Math.max(0, Math.floor(cx / step)));
      const row = Math.min(rows - 1, Math.max(0, Math.floor(cy / step)));
      const to = Math.min(count - 1, Math.max(0, row * COLS + col));
      if (to !== last.value) {
        last.value = to;
        scheduleOnRN(onHover, to);
      }
    })
    .onFinalize(() => {
      if (lift.value === 0) return;
      const to = last.value;
      // Land on the new spot from where the finger left it
      x.value = x.value + tx.value;
      y.value = y.value + ty.value;
      tx.value = 0;
      ty.value = 0;
      x.value = withTiming((to % COLS) * step, { duration: 180 });
      y.value = withTiming(Math.floor(to / COLS) * step, { duration: 180 });
      lift.value = withTiming(0, { duration: 150 });
      scheduleOnRN(onDrop, index, to);
    });

  const tap = Gesture.Tap()
    .maxDuration(240)
    .onEnd((_e, ok) => {
      if (ok) scheduleOnRN(onPress, index);
    });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value + tx.value },
      { translateY: y.value + ty.value },
      { scale: 1 + lift.value * 0.06 },
    ],
    zIndex: lift.value > 0 ? 10 : 1,
    shadowOpacity: lift.value * 0.25,
    elevation: lift.value * 8,
  }));

  return (
    <Animated.View style={[st.tile, { width: size, height: size }, style]}>
      <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
        <Animated.View style={st.fill}>{image}</Animated.View>
      </GestureDetector>
      {overlay}
    </Animated.View>
  );
};

function PhotoGrid<T>({
  items,
  keyOf,
  renderImage,
  renderOverlay,
  onPress,
  onMove,
  canDrag,
  extra,
}: Props<T>) {
  const [width, setWidth] = useState(0);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const size = width ? (width - GAP * (COLS - 1)) / COLS : 0;
  const slots = items.length + (extra ? 1 : 0);
  const rows = Math.max(1, Math.ceil(slots / COLS));

  const onStart = useCallback((i: number) => {
    setFrom(i);
    setTo(i);
  }, []);
  const onHover = useCallback((i: number) => setTo(i), []);
  const onDrop = useCallback(
    (a: number, b: number) => {
      setFrom(null);
      setTo(null);
      if (a !== b) onMove(a, b);
    },
    [onMove],
  );

  const extraPos = posOf(items.length, size);

  return (
    <GestureHandlerRootView>
      <View
        style={{ height: size ? rows * size + (rows - 1) * GAP : SIZE(100) }}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
      >
        {size > 0 &&
          items.map((item, i) => (
            <Tile
              key={keyOf(item)}
              index={i}
              count={items.length}
              size={size}
              shown={shownAt(i, from, to)}
              dragging={from === i}
              canDrag={canDrag && items.length > 1}
              onStart={onStart}
              onHover={onHover}
              onDrop={onDrop}
              onPress={onPress}
              image={renderImage(item, i)}
              overlay={renderOverlay?.(item, i)}
            />
          ))}
        {size > 0 && extra ? (
          <View
            style={[
              st.tile,
              {
                width: size,
                height: size,
                transform: [
                  { translateX: extraPos.x },
                  { translateY: extraPos.y },
                ],
              },
            ]}
          >
            {extra}
          </View>
        ) : null}
      </View>
    </GestureHandlerRootView>
  );
}

const st = StyleSheet.create({
  tile: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: SIZE(10),
    overflow: 'hidden',
    backgroundColor: '#F2F4F7',
    shadowColor: '#101828',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  fill: { flex: 1 },
});

export default PhotoGrid;
