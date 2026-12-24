// Clinic logo and photo gallery (switches clinicLogo / clinicPhotos).
// Managers add, remove and reorder; staff can view.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import {
  deleteClinicImage,
  deleteClinicLogo,
  getClinicImages,
  getClinicLogo,
  parseApiError,
  reorderClinicImages,
  uploadClinicImage,
  uploadClinicLogo,
} from '../../services/api';
import type { ClinicImage, ClinicLogo } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import {
  needsCompression,
  pickImage,
  prepareImage,
  prepareLogo,
} from '../../utils/image';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ActionButton, ErrorBanner, Sheet, uiStyles } from '../ui';
import PhotoGrid from './PhotoGrid';

const MAX_PHOTOS = 10;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Empty-logo icon (same picture shape as the web)
const PictureIcon: React.FC = () => (
  <Svg width={SIZE(22)} height={SIZE(22)} viewBox="0 0 24 24" fill="none">
    <Rect
      x={3}
      y={3}
      width={18}
      height={18}
      rx={3}
      stroke={colors.primary}
      strokeWidth={1.8}
    />
    <Circle
      cx={8.5}
      cy={8.5}
      r={1.5}
      stroke={colors.primary}
      strokeWidth={1.8}
    />
    <Path
      d="M21 15l-5-5L5 21"
      stroke={colors.primary}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// Small round button on a photo tile (‹ › ✕)
const TileBtn: React.FC<{
  label: string;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}> = ({ label, a11y, onPress, disabled, danger }) => (
  <TouchableOpacity
    style={[st.tileBtn, danger && st.tileBtnDanger, disabled && st.off]}
    onPress={onPress}
    disabled={disabled}
    accessibilityLabel={a11y}
    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
  >
    <Text allowFontScaling={false} style={st.tileBtnText}>
      {label}
    </Text>
  </TouchableOpacity>
);

const ClinicPhotosSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  inline?: boolean | 'page';
}> = ({ visible, onClose, inline }) => {
  const { activeContext, setActiveContext } = useAppContext();
  const { isOn, reload: reloadFeatures } = useFeatures();
  const canEdit = activeContext?.role === 'medical-center-manager';
  const galleryOn = isOn('clinicPhotos');
  const logoOn = isOn('clinicLogo');

  const [images, setImages] = useState<ClinicImage[]>([]);
  const [logo, setLogo] = useState<ClinicLogo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  // Over 2 MB: shrunk on the phone first, the same as the web
  const [compressing, setCompressing] = useState(false);
  // The photo being added right now, shown as a tile with a spinner
  const [pendingUri, setPendingUri] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handle = useCallback(
    (err: unknown) => {
      const e = parseApiError(err);
      if (e.code === 'FEATURE_DISABLED') {
        reloadFeatures();
        onClose();
        return;
      }
      setError(e.message);
    },
    [reloadFeatures, onClose],
  );

  useEffect(() => {
    if (!visible) return;
    setError('');
    setLoading(true);
    Promise.all([
      galleryOn
        ? getClinicImages().then(r => r.success && setImages(r.data))
        : null,
      logoOn ? getClinicLogo().then(r => r.success && setLogo(r.data)) : null,
    ])
      .catch(handle)
      .finally(() => setLoading(false));
  }, [visible, galleryOn, logoOn, handle]);

  const applyLogo = (next: ClinicLogo | null) => {
    setLogo(next);
    if (activeContext)
      setActiveContext({
        ...activeContext,
        medicalCenter: { ...activeContext.medicalCenter, logo: next },
      });
  };

  const changeLogo = async () => {
    const files = await pickImage();
    const file = files?.[0];
    if (!file) return;
    setError('');
    setBusy('logo');
    setProgress(0);
    try {
      setCompressing(needsCompression(file));
      const prepared = await prepareLogo(file);
      setCompressing(false);
      if (!prepared.file) {
        setError(prepared.error);
        return;
      }
      const res = await uploadClinicLogo(prepared.file, setProgress);
      applyLogo(res.data);
    } catch (err) {
      handle(err);
    } finally {
      setCompressing(false);
      setBusy(null);
    }
  };

  // Same as the web: view the logo; removing asks first
  const [viewLogo, setViewLogo] = useState(false);
  const [confirmRemoveLogo, setConfirmRemoveLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const doRemoveLogo = async () => {
    setRemovingLogo(true);
    try {
      await deleteClinicLogo();
      applyLogo(null);
      setConfirmRemoveLogo(false);
    } catch (err) {
      setConfirmRemoveLogo(false);
      handle(err);
    } finally {
      setRemovingLogo(false);
    }
  };

  const remaining = MAX_PHOTOS - images.length;

  const addPhotos = async () => {
    if (remaining <= 0) {
      setError(`You can add up to ${MAX_PHOTOS} photos.`);
      return;
    }
    const files = await pickImage({ selectionLimit: remaining });
    if (!files) return;
    setError('');
    const accepted = files.slice(0, remaining);
    const notes: string[] = [];
    if (files.length > accepted.length)
      notes.push(
        `Only ${remaining} more photo${
          remaining === 1 ? '' : 's'
        } could be added.`,
      );
    // One at a time, so they're added in the order picked
    for (let i = 0; i < accepted.length; i++) {
      const picked = accepted[i];
      setBusy(`photo ${i + 1} of ${accepted.length}`);
      setPendingUri(picked.uri);
      setProgress(0);
      setCompressing(needsCompression(picked));
      const prepared = await prepareImage(picked);
      setCompressing(false);
      if (!prepared.file) {
        notes.push(`${picked.name}: ${prepared.error}`);
        continue;
      }
      const f = prepared.file;
      if (!PHOTO_TYPES.includes(f.type)) {
        notes.push(`${f.name}: please choose a JPEG, PNG or WebP image.`);
        continue;
      }
      try {
        const res = await uploadClinicImage(f, setProgress);
        setImages(list => [...list, res.data]);
      } catch (err) {
        const e = parseApiError(err);
        if (e.code === 'FEATURE_DISABLED') {
          handle(err);
          break;
        }
        notes.push(`${f.name}: ${e.message}`);
      }
    }
    setPendingUri(null);
    setBusy(null);
    if (notes.length) setError(notes.join('\n'));
  };

  const reorder = async (next: ClinicImage[]) => {
    const before = images;
    setImages(next);
    setBusy('order');
    try {
      const r = await reorderClinicImages(next.map(i => i.id));
      if (r.data) setImages(r.data);
    } catch (err) {
      setImages(before);
      handle(err);
    } finally {
      setBusy(null);
    }
  };

  const move = (idx: number, to: number) => {
    const next = [...images];
    const [it] = next.splice(idx, 1);
    next.splice(to, 0, it);
    reorder(next);
  };

  // Same as the web: tap = full view; ‹ › ✕ on each tile; delete asks first
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ClinicImage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const doDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteClinicImage(confirmDelete.id);
      setImages(list => list.filter(i => i.id !== confirmDelete.id));
      setConfirmDelete(null);
    } catch (err) {
      if (parseApiError(err).code === 'NOT_FOUND') {
        setImages(list => list.filter(i => i.id !== confirmDelete.id));
        setConfirmDelete(null);
      } else {
        setConfirmDelete(null);
        handle(err);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Sheet
      inline={inline}
      visible={visible}
      title="Photos"
      onClose={busy ? () => {} : onClose}
    >
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          {galleryOn && (
            <>
              <View style={uiStyles.rowBetween}>
                <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
                  Clinic Photos
                </Text>
              </View>
              <Text allowFontScaling={false} style={uiStyles.muted}>
                Patients see these when they open your clinic in the Aptly app.{' '}
                {images.length} / {MAX_PHOTOS} photos.
                {canEdit
                  ? ' The first photo is the cover. Hold and drag a photo to change the order.'
                  : ' Only the clinic manager can add, remove or reorder photos.'}
              </Text>
              {images.length === 0 && !pendingUri && !canEdit ? (
                <Text allowFontScaling={false} style={uiStyles.muted}>
                  {canEdit
                    ? 'No photos yet. Add photos so patients can see your clinic.'
                    : 'No photos yet.'}
                </Text>
              ) : (
                <PhotoGrid
                  items={images}
                  keyOf={img => img.id}
                  canDrag={canEdit && !busy}
                  onPress={i => setViewIndex(i)}
                  onMove={move}
                  renderImage={img => (
                    <Image
                      source={{ uri: img.thumbnailUrl || img.url }}
                      style={st.tileImg}
                      accessibilityLabel="Clinic photo"
                    />
                  )}
                  renderOverlay={(img, i) => (
                    <>
                      {i === 0 && (
                        <View style={st.cover} pointerEvents="none">
                          <Text allowFontScaling={false} style={st.coverText}>
                            Cover
                          </Text>
                        </View>
                      )}
                      {canEdit && (
                        <View style={st.tileTools} pointerEvents="box-none">
                          <TileBtn
                            label="‹"
                            a11y="Move left"
                            disabled={!!busy || i === 0}
                            onPress={() => move(i, i - 1)}
                          />
                          <TileBtn
                            label="›"
                            a11y="Move right"
                            disabled={!!busy || i === images.length - 1}
                            onPress={() => move(i, i + 1)}
                          />
                          <View style={st.flex} />
                          <TileBtn
                            label="✕"
                            a11y="Delete photo"
                            danger
                            disabled={!!busy}
                            onPress={() => setConfirmDelete(img)}
                          />
                        </View>
                      )}
                    </>
                  )}
                  extra={
                    pendingUri ? (
                      <>
                        <Image
                          source={{ uri: pendingUri }}
                          style={st.tileImg}
                        />
                        <View style={st.pendingOverlay}>
                          <ActivityIndicator color={colors.white} />
                          <Text allowFontScaling={false} style={st.pendingText}>
                            {compressing ? 'Compressing…' : `${progress}%`}
                          </Text>
                          {busy?.includes(' of ') &&
                            !busy.endsWith(' of 1') && (
                              <Text
                                allowFontScaling={false}
                                style={st.pendingSub}
                              >
                                {busy.replace('photo ', '')}
                              </Text>
                            )}
                        </View>
                        <View style={st.pendingBarTrack}>
                          <View
                            style={[
                              st.pendingBar,
                              { width: `${compressing ? 0 : progress}%` },
                            ]}
                          />
                        </View>
                      </>
                    ) : canEdit ? (
                      // Same as the web's last tile: "+ Add photos"
                      <TouchableOpacity
                        style={[st.addTile, remaining <= 0 && st.addTileOff]}
                        onPress={addPhotos}
                        disabled={remaining <= 0 || !!busy}
                        activeOpacity={0.7}
                        accessibilityLabel="Add photos"
                      >
                        <Text
                          allowFontScaling={false}
                          style={[st.addPlus, remaining <= 0 && st.addOffText]}
                        >
                          +
                        </Text>
                        <Text
                          allowFontScaling={false}
                          style={[st.addLabel, remaining <= 0 && st.addOffText]}
                        >
                          {remaining <= 0 ? 'Limit reached' : 'Add photos'}
                        </Text>
                        <Text allowFontScaling={false} style={st.addHint}>
                          {remaining <= 0
                            ? `Up to ${MAX_PHOTOS} photos`
                            : 'JPG, PNG, WebP · auto-compressed over 2 MB'}
                        </Text>
                      </TouchableOpacity>
                    ) : undefined
                  }
                />
              )}
            </>
          )}

          {logoOn && (
            <>
              {galleryOn && <View style={st.divider} />}
              <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
                Clinic Logo
              </Text>
              <Text allowFontScaling={false} style={uiStyles.muted}>
                {canEdit
                  ? 'Shown next to your clinic name in the Aptly app. PNG, JPG or WebP, at least 128×128 px, auto-compressed over 2 MB. Square with a transparent background works best.'
                  : 'Shown next to your clinic name in the Aptly app. Only the clinic manager can change it.'}
              </Text>
              <View style={st.logoRow}>
                <TouchableOpacity
                  style={[st.logoBox, !logo && st.logoBoxEmpty]}
                  activeOpacity={0.8}
                  disabled={!!busy || (!logo && !canEdit)}
                  onPress={() => (logo ? setViewLogo(true) : changeLogo())}
                  accessibilityLabel={logo ? 'View logo' : 'Upload logo'}
                >
                  {logo ? (
                    <Image
                      source={{ uri: logo.thumbnailUrl || logo.url }}
                      style={st.logoImg}
                      resizeMode="contain"
                    />
                  ) : (
                    <>
                      <PictureIcon />
                      <Text allowFontScaling={false} style={st.logoEmptyText}>
                        {canEdit ? 'Add' : 'No logo'}
                      </Text>
                    </>
                  )}
                  {busy === 'logo' && (
                    <View style={st.pendingOverlay}>
                      <ActivityIndicator color={colors.white} size="small" />
                      <Text allowFontScaling={false} style={st.pendingSub}>
                        {compressing ? 'Compressing…' : `${progress}%`}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
                {canEdit && (
                  <View style={st.logoActions}>
                    <TouchableOpacity
                      style={[st.logoBtn, !!busy && st.off]}
                      onPress={changeLogo}
                      disabled={!!busy}
                    >
                      <Text allowFontScaling={false} style={st.logoBtnText}>
                        {busy === 'logo'
                          ? compressing
                            ? 'Compressing…'
                            : 'Uploading…'
                          : logo
                          ? 'Replace'
                          : 'Upload logo'}
                      </Text>
                    </TouchableOpacity>
                    {logo && (
                      <TouchableOpacity
                        style={[st.logoBtn, st.logoBtnDanger, !!busy && st.off]}
                        onPress={() => setConfirmRemoveLogo(true)}
                        disabled={!!busy}
                      >
                        <Text
                          allowFontScaling={false}
                          style={[st.logoBtnText, st.logoBtnDangerText]}
                        >
                          Remove
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            </>
          )}

          {busy && busy !== 'logo' && !busy.startsWith('photo') && (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Saving…
            </Text>
          )}
          <ErrorBanner message={error} />
        </>
      )}

      {/* Full view, like the web's viewer */}
      <Modal
        visible={viewIndex !== null && !!images[viewIndex ?? 0]}
        transparent
        animationType="fade"
        onRequestClose={() => setViewIndex(null)}
      >
        <View style={st.viewer}>
          {viewIndex !== null && images[viewIndex] && (
            <>
              <View style={st.viewerTop}>
                <Text allowFontScaling={false} style={st.viewerCount}>
                  {viewIndex === 0 ? 'Cover · ' : ''}
                  {viewIndex + 1} / {images.length}
                </Text>
                <TouchableOpacity
                  onPress={() => setViewIndex(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Close"
                >
                  <Text allowFontScaling={false} style={st.viewerClose}>
                    ✕
                  </Text>
                </TouchableOpacity>
              </View>
              <Image
                source={{ uri: images[viewIndex].url }}
                style={st.viewerImg}
                resizeMode="contain"
              />
              <View style={st.viewerNav}>
                <TouchableOpacity
                  style={[st.viewerBtn, viewIndex === 0 && st.off]}
                  disabled={viewIndex === 0}
                  onPress={() => setViewIndex(v => Math.max(0, (v ?? 0) - 1))}
                  accessibilityLabel="Previous"
                >
                  <Text allowFontScaling={false} style={st.viewerBtnText}>
                    ‹
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    st.viewerBtn,
                    viewIndex === images.length - 1 && st.off,
                  ]}
                  disabled={viewIndex === images.length - 1}
                  onPress={() =>
                    setViewIndex(v => Math.min(images.length - 1, (v ?? 0) + 1))
                  }
                  accessibilityLabel="Next"
                >
                  <Text allowFontScaling={false} style={st.viewerBtnText}>
                    ›
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </Modal>

      {/* Delete confirmation, same words as the web */}
      <Modal
        visible={!!confirmDelete}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
      >
        <View style={st.dialogBackdrop}>
          <View style={st.dialog}>
            <Text allowFontScaling={false} style={st.dialogTitle}>
              Delete this photo?
            </Text>
            {confirmDelete && (
              <Image
                source={{
                  uri: confirmDelete.thumbnailUrl || confirmDelete.url,
                }}
                style={st.dialogImg}
              />
            )}
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Patients won't see it any more. This can't be undone.
            </Text>
            <View style={st.dialogBtns}>
              <ActionButton
                label="Cancel"
                variant="outline"
                onPress={() => setConfirmDelete(null)}
                disabled={deleting}
              />
              <TouchableOpacity
                style={[st.dangerBtn, deleting && st.off]}
                onPress={doDelete}
                disabled={deleting}
              >
                <Text allowFontScaling={false} style={st.dangerText}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* Logo full view */}
      <Modal
        visible={viewLogo && !!logo}
        transparent
        animationType="fade"
        onRequestClose={() => setViewLogo(false)}
      >
        <TouchableOpacity
          style={[st.viewer, st.viewerCenter]}
          activeOpacity={1}
          onPress={() => setViewLogo(false)}
        >
          {logo && (
            <>
              <Image
                source={{ uri: logo.url }}
                style={st.viewerLogo}
                resizeMode="contain"
              />
              {logo.width && logo.height ? (
                <Text allowFontScaling={false} style={st.viewerCount}>
                  {logo.width} × {logo.height} px
                </Text>
              ) : null}
            </>
          )}
        </TouchableOpacity>
      </Modal>

      {/* Remove logo, same words as the web */}
      <Modal
        visible={confirmRemoveLogo && !!logo}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!removingLogo) setConfirmRemoveLogo(false);
        }}
      >
        <View style={st.dialogBackdrop}>
          <View style={st.dialog}>
            <Text allowFontScaling={false} style={st.dialogTitle}>
              Remove the clinic logo?
            </Text>
            {logo && (
              <View style={st.dialogLogoBox}>
                <Image
                  source={{ uri: logo.thumbnailUrl || logo.url }}
                  style={st.logoImg}
                  resizeMode="contain"
                />
              </View>
            )}
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Patients won't see it any more. You can upload a new one at any
              time.
            </Text>
            <View style={st.dialogBtns}>
              <ActionButton
                label="Cancel"
                variant="outline"
                onPress={() => setConfirmRemoveLogo(false)}
                disabled={removingLogo}
              />
              <TouchableOpacity
                style={[st.dangerBtn, removingLogo && st.off]}
                onPress={doRemoveLogo}
                disabled={removingLogo}
              >
                <Text allowFontScaling={false} style={st.dangerText}>
                  {removingLogo ? 'Removing…' : 'Remove'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </Sheet>
  );
};

const st = StyleSheet.create({
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: SIZE(4),
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(14) },
  logoBox: {
    width: SIZE(84),
    height: SIZE(84),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    overflow: 'hidden',
    gap: SIZE(4),
  },
  logoBoxEmpty: {
    borderStyle: 'dashed',
    borderWidth: 1.5,
    borderColor: '#B2CCFF',
    backgroundColor: '#F5F9FF',
  },
  logoEmptyText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  logoImg: { width: SIZE(72), height: SIZE(72) },
  logoActions: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(8),
  },
  logoBtn: {
    paddingVertical: SIZE(9),
    paddingHorizontal: SIZE(14),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: '#D0D5DD',
    backgroundColor: colors.white,
  },
  logoBtnText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  logoBtnDanger: { borderColor: '#FECDCA' },
  logoBtnDangerText: { color: '#D92D20' },
  viewerCenter: { alignItems: 'center' },
  viewerLogo: {
    width: '70%',
    aspectRatio: 1,
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
  },
  dialogLogoBox: {
    alignSelf: 'center',
    width: SIZE(96),
    height: SIZE(96),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileImg: { width: '100%', height: '100%' },
  pendingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16,24,40,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(4),
  },
  pendingText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  pendingSub: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: '#E4E7EC',
  },
  pendingBarTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: SIZE(4),
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  pendingBar: { height: '100%', backgroundColor: colors.primary },
  addTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(2),
    padding: SIZE(8),
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B2CCFF',
    borderRadius: SIZE(10),
  },
  addTileOff: { borderColor: '#D0D5DD', backgroundColor: '#F9FAFB' },
  addPlus: {
    fontSize: SIZE(26),
    lineHeight: SIZE(28),
    fontFamily: fonts.regular,
    color: colors.primary,
  },
  addLabel: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  addOffText: { color: '#A0A5B1' },
  addHint: {
    fontSize: SIZE(10),
    lineHeight: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
  flex: { flex: 1 },
  off: { opacity: 0.35 },
  tileTools: {
    position: 'absolute',
    left: SIZE(6),
    right: SIZE(6),
    bottom: SIZE(6),
    flexDirection: 'row',
    gap: SIZE(4),
  },
  tileBtn: {
    width: SIZE(26),
    height: SIZE(26),
    borderRadius: SIZE(13),
    backgroundColor: 'rgba(16,24,40,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBtnDanger: { backgroundColor: 'rgba(217,45,32,0.9)' },
  tileBtnText: {
    color: colors.white,
    fontSize: SIZE(15),
    lineHeight: SIZE(18),
    fontFamily: fonts.semiBold,
  },
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    paddingVertical: SIZE(48),
  },
  viewerTop: {
    position: 'absolute',
    top: SIZE(48),
    left: SIZE(20),
    right: SIZE(20),
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 1,
  },
  viewerCount: {
    color: colors.white,
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
  },
  viewerClose: { color: colors.white, fontSize: SIZE(22) },
  viewerImg: { width: '100%', height: '75%' },
  viewerNav: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SIZE(24),
    marginTop: SIZE(16),
  },
  viewerBtn: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(22),
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBtnText: {
    color: colors.white,
    fontSize: SIZE(24),
    lineHeight: SIZE(28),
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16,24,40,0.5)',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  dialog: {
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    padding: SIZE(20),
    gap: SIZE(12),
  },
  dialogTitle: {
    fontSize: SIZE(17),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  dialogImg: { width: '100%', height: SIZE(160), borderRadius: SIZE(10) },
  dialogBtns: { flexDirection: 'row', gap: SIZE(10), marginTop: SIZE(4) },
  dangerBtn: {
    flex: 1,
    backgroundColor: '#D92D20',
    borderRadius: SIZE(10),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SIZE(12),
  },
  dangerText: {
    color: colors.white,
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
  },
  cover: {
    position: 'absolute',
    left: SIZE(6),
    top: SIZE(6),
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: SIZE(6),
    paddingHorizontal: SIZE(6),
    paddingVertical: SIZE(2),
  },
  coverText: {
    fontSize: SIZE(10),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
});

export default ClinicPhotosSheet;
