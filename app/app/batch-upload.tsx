import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import LinkInput from '../components/link-input';
import SafeThumb from '../components/safe-thumb';
import theme from '../constants/theme';
import { BATCH_MAX_FILES, isWebLink, uploadImagesBatch } from '../services/api';
import { saveBatchImages } from '../services/batch-store';
import { openPhotoEditor } from '../services/photo-edit-store';

const PADDING = 22;
const GAP = 10;
const COLUMNS = 3;

export default function BatchUploadScreen() {
  const [imageUris, setImageUris] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const { width } = useWindowDimensions();

  const tileSize = Math.floor((width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const remaining = BATCH_MAX_FILES - imageUris.length;

  const addImages = (uris: string[]) => {
    if (uris.length > remaining) {
      Alert.alert(
        '최대 장수 초과',
        `한 번에 최대 ${BATCH_MAX_FILES}장까지 분석할 수 있어 ${remaining}장만 추가했습니다.`
      );
    }
    setImageUris((prev) => [...prev, ...uris].slice(0, BATCH_MAX_FILES));
  };

  const pickImages = async () => {
    if (remaining <= 0) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        '권한 필요',
        '이미지를 선택하려면 사진 접근 권한이 필요합니다.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 1,
    });

    if (!result.canceled) {
      addImages(result.assets.map((asset) => asset.uri));
    }
  };

  const takePhoto = async () => {
    if (remaining <= 0) return;

    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        '권한 필요',
        '사진을 촬영하려면 카메라 접근 권한이 필요합니다.'
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (!result.canceled) {
      // 촬영 직후 확인 화면 → [추가하기] 를 누르면 목록에 추가
      openPhotoEditor({
        uri: result.assets[0].uri,
        mode: 'confirm',
        confirmLabel: '추가하기',
        onDone: (uri) => addImages([uri]),
      });
    }
  };

  const removeImage = (index: number) => {
    setImageUris((prev) => prev.filter((_, i) => i !== index));
  };

  // 링크로 추가: 분석할 때 서버가 주소에서 이미지를 받아옴
  const addLink = async (url: string) => {
    if (imageUris.length >= BATCH_MAX_FILES) {
      throw new Error(`한 번에 최대 ${BATCH_MAX_FILES}개까지 분석할 수 있습니다.`);
    }
    setImageUris((prev) => [...prev, url].slice(0, BATCH_MAX_FILES));
  };

  // 썸네일을 누르면 그 사진만 자르기 (선택 사항, 링크 항목은 서버가 받으므로 제외)
  const cropImage = (index: number) => {
    if (isWebLink(imageUris[index])) return;
    openPhotoEditor({
      uri: imageUris[index],
      mode: 'crop',
      onDone: (uri) => setImageUris((prev) => prev.map((u, i) => (i === index ? uri : u))),
    });
  };

  const startAnalysis = async () => {
    if (imageUris.length === 0) {
      Alert.alert('이미지 필요', '분석할 이미지를 먼저 선택해주세요.');
      return;
    }

    setUploading(true);
    try {
      const response = await uploadImagesBatch(imageUris);
      saveBatchImages(response.batch_id, response.orderedUris); // 서버 처리 순서(파일 → 링크)와 맞춤

      router.push({
        pathname: '/batch-loading',
        params: { batchId: response.batch_id },
      });
    } catch (error) {
      console.log(error);
      Alert.alert('오류', '서버 연결 또는 업로드 중 문제가 발생했습니다.');
    } finally {
      setUploading(false);
    }
  };

  const tileStyle = { width: tileSize, height: tileSize };
  const canAdd = remaining > 0 && !uploading;
  const canStart = imageUris.length > 0 && !uploading;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>여러 장 한 번에 분석</Text>

        <Text style={styles.desc}>
          최대 {BATCH_MAX_FILES}장까지 선택할 수 있습니다. 사진마다 따로 판정하고,
          의심되는 사진부터 보여 드립니다.
        </Text>

        <View style={styles.grid}>
          {imageUris.map((uri, index) => (
            <View key={`${index}-${uri}`} style={[styles.tile, tileStyle]}>
              <Pressable
                style={styles.tileImage}
                onPress={() => cropImage(index)}
                disabled={uploading}
              >
                <SafeThumb uri={uri} style={styles.tileImage} />
              </Pressable>
              <Text style={styles.tileIndex}>{index + 1}</Text>
              {isWebLink(uri) && (
                <View style={styles.linkBadge} pointerEvents="none">
                  <Ionicons name="link-outline" size={12} color={theme.text} />
                  <Text style={styles.linkBadgeText}>링크</Text>
                </View>
              )}
              <Pressable
                style={styles.removeBtn}
                onPress={() => removeImage(index)}
                disabled={uploading}
                hitSlop={8}
              >
                <Ionicons name="close" size={14} color={theme.text} />
              </Pressable>
            </View>
          ))}

          {remaining > 0 && (
            <Pressable
              style={[styles.tile, styles.addTile, tileStyle]}
              onPress={pickImages}
              disabled={!canAdd}
            >
              <Ionicons name="add" size={32} color={theme.accent} />
              <Text style={styles.addText}>사진 추가</Text>
            </Pressable>
          )}
        </View>

        <Text style={styles.countText}>
          {imageUris.length} / {BATCH_MAX_FILES}장 선택됨
        </Text>

        <View style={styles.sourceRow}>
          <Pressable
            style={[styles.sourceBtn, !canAdd && styles.disabled]}
            onPress={pickImages}
            disabled={!canAdd}
          >
            <Ionicons name="images-outline" size={20} color={theme.accent} />
            <Text style={styles.sourceBtnText}>갤러리에서 추가</Text>
          </Pressable>
          <Pressable
            style={[styles.sourceBtn, !canAdd && styles.disabled]}
            onPress={takePhoto}
            disabled={!canAdd}
          >
            <Ionicons name="camera-outline" size={20} color={theme.accent} />
            <Text style={styles.sourceBtnText}>촬영 추가</Text>
          </Pressable>
        </View>

        <LinkInput
          title="링크로 추가"
          description="이미지 주소나 기사·SNS 페이지 주소를 넣으면 목록에 추가하고, 분석할 때 서버가 받아옵니다. 인스타그램 여러 장 게시물은 여기서는 한 장만 분석합니다 (전체는 처음 화면의 '복사한 링크로 바로 분석')."
          buttonLabel="추가"
          onSubmit={addLink}
          disabled={!canAdd}
        />

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>• 사진 위의 ✕ 를 누르면 목록에서 뺄 수 있습니다</Text>
          <Text style={styles.infoText}>• 사진을 누르면 그 사진만 자를 수 있습니다 (링크 항목 제외)</Text>
          <Text style={styles.infoText}>• 얼굴이 선명하게 보이는 사진일수록 정확합니다</Text>
          <Text style={styles.infoText}>• 사진이 많고 클수록 업로드 시간이 길어집니다</Text>
        </View>
      </ScrollView>

      <Pressable
        style={[styles.btn, !canStart && styles.disabled]}
        onPress={startAnalysis}
        disabled={!canStart}
      >
        {uploading ? (
          <View style={styles.btnRow}>
            <ActivityIndicator color={theme.text} />
            <Text style={styles.btnText}>사진 업로드 중...</Text>
          </View>
        ) : (
          <Text style={styles.btnText}>AI 분석 시작 ({imageUris.length}장)</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
  },

  content: {
    padding: PADDING,
    paddingBottom: 12,
  },

  title: {
    color: theme.text,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 20,
  },

  desc: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 10,
    marginBottom: 20,
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },

  tile: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: theme.card,
  },

  tileImage: {
    width: '100%',
    height: '100%',
  },

  linkBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },

  linkBadgeText: {
    color: theme.text,
    fontSize: 11,
    fontWeight: '700',
  },

  tileIndex: {
    position: 'absolute',
    left: 6,
    top: 6,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.6)',
    color: theme.text,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },

  removeBtn: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  addTile: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  addText: {
    color: theme.subText,
    fontSize: 12,
    marginTop: 4,
  },

  countText: {
    color: theme.subText,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 14,
  },

  sourceRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },

  sourceBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
  },

  sourceBtnText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '600',
  },

  infoBox: {
    backgroundColor: theme.card2,
    borderRadius: 18,
    padding: 18,
    marginTop: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },

  infoText: {
    color: theme.subText,
    fontSize: 14,
    marginBottom: 8,
  },

  btn: {
    backgroundColor: theme.primary,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
    marginHorizontal: PADDING,
    marginTop: 8,
    marginBottom: 20,
  },

  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  btnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },

  disabled: {
    opacity: 0.45,
  },
});
