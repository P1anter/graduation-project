import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatTime } from '../components/frame-chart';
import LinkInput from '../components/link-input';
import theme from '../constants/theme';
import { analyzeUrl, uploadVideo, URL_VIDEO_MAX_SEC, VIDEO_MAX_SEC } from '../services/api';
import { openUrlAnalysis } from '../services/link-flow';

const WARNING = '#FFB547';

const formatSize = (bytes?: number) =>
  bytes ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : '크기 알 수 없음';

// expo-image-picker 의 영상 길이 단위가 휴대폰은 밀리초, 웹은 초라서 초로 맞춤. 알 수 없으면 null
const durationSec = (asset: ImagePicker.ImagePickerAsset) => {
  if (!asset.duration) return null;
  return Platform.OS === 'web' ? asset.duration : asset.duration / 1000;
};

export default function VideoUploadScreen() {
  const [video, setVideo] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  // 안내는 팝업 대신 화면에 표시 (웹에서는 팝업이 뜨지 않음)
  const [notice, setNotice] = useState<string | null>(null);

  const selectVideo = (asset: ImagePicker.ImagePickerAsset) => {
    const seconds = durationSec(asset) ?? 0; // 길이를 알 수 없으면 서버에서 확인
    if (seconds > VIDEO_MAX_SEC + 0.5) {
      setNotice(
        `${VIDEO_MAX_SEC}초 이하 영상만 분석할 수 있습니다. (선택한 영상: ${Math.round(seconds)}초)`
      );
      return;
    }
    setNotice(null);
    setVideo(asset);
  };

  const pickVideo = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setNotice('영상을 선택하려면 사진·동영상 접근 권한이 필요합니다.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
    });

    if (!result.canceled) {
      selectVideo(result.assets[0]);
    }
  };

  // 링크 분석: 서버가 주소에서 영상을 받아 분석
  // (이미지 주소·릴스면 사진 분석, 인스타그램 여러 장 게시물이면 여러 장 분석 화면으로)
  const analyzeLink = async (url: string) => {
    openUrlAnalysis(await analyzeUrl(url));
  };

  const recordVideo = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      setNotice('영상을 촬영하려면 카메라 접근 권한이 필요합니다.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: VIDEO_MAX_SEC,
    });

    if (!result.canceled) {
      selectVideo(result.assets[0]);
    }
  };

  const startAnalysis = async () => {
    if (!video) {
      setNotice('분석할 영상을 먼저 선택해주세요.');
      return;
    }

    setUploading(true);
    setNotice(null);
    try {
      const response = await uploadVideo(video.uri, video.mimeType);

      router.push({
        pathname: '/video-loading',
        params: { videoId: response.video_id },
      });
    } catch (error) {
      console.log(error);
      // 서버가 보낸 안내(30초 초과 등)만 그대로 보여주고, 연결 실패(TypeError) 등은 공통 문구
      const serverNotice =
        error instanceof Error &&
        !(error instanceof TypeError) &&
        !error.message.startsWith('서버 오류');
      setNotice(
        serverNotice ? (error as Error).message : '서버 연결 또는 업로드 중 문제가 발생했습니다.'
      );
    } finally {
      setUploading(false);
    }
  };

  const seconds = video ? durationSec(video) : null;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>영상 분석</Text>

        <Text style={styles.desc}>
          {VIDEO_MAX_SEC}초 이하 영상을 올리면 장면 16개를 고르게 뽑아 하나씩 분석하고, 종합
          판정과 장면별 그래프를 보여 드립니다.
        </Text>

        <Pressable style={styles.videoBox} onPress={pickVideo} disabled={uploading}>
          {video ? (
            <View style={styles.videoInfo}>
              <Ionicons name="film-outline" size={54} color={theme.accent} />
              <Text style={styles.videoName} numberOfLines={1}>
                {video.fileName || '선택한 영상'}
              </Text>
              <Text style={styles.videoMeta}>
                {seconds !== null ? formatTime(seconds) : '길이 알 수 없음'} ·{' '}
                {formatSize(video.fileSize)}
                {video.width && video.height ? ` · ${video.width}×${video.height}` : ''}
              </Text>
              <Text style={styles.changeText}>탭하여 다른 영상 선택</Text>
            </View>
          ) : (
            <>
              <Ionicons name="videocam-outline" size={60} color={theme.accent} />
              <Text style={styles.uploadText}>탭하여 영상 선택</Text>
            </>
          )}
        </Pressable>

        <View style={styles.sourceRow}>
          <Pressable
            style={[styles.sourceBtn, uploading && styles.disabled]}
            onPress={pickVideo}
            disabled={uploading}
          >
            <Ionicons name="folder-open-outline" size={20} color={theme.accent} />
            <Text style={styles.sourceBtnText}>갤러리에서 선택</Text>
          </Pressable>
          <Pressable
            style={[styles.sourceBtn, uploading && styles.disabled]}
            onPress={recordVideo}
            disabled={uploading}
          >
            <Ionicons name="videocam-outline" size={20} color={theme.accent} />
            <Text style={styles.sourceBtnText}>영상 촬영</Text>
          </Pressable>
        </View>

        {notice && (
          <View style={styles.noticeBox}>
            <Ionicons name="warning-outline" size={18} color={WARNING} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        <LinkInput
          title="링크로 분석"
          description={`영상 파일 주소(mp4·mov 등)나 기사·SNS·인스타그램 게시물 주소를 넣으면 서버가 받아서 분석합니다. 링크 영상은 길면 앞 ${URL_VIDEO_MAX_SEC / 60}분만 분석합니다. (인스타그램 릴스는 영상 대신 대표 이미지로 분석)`}
          buttonLabel="분석"
          onSubmit={analyzeLink}
          disabled={uploading}
        />

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>• {VIDEO_MAX_SEC}초 이하 영상만 분석할 수 있습니다</Text>
          <Text style={styles.infoText}>• 얼굴이 크고 선명하게 나온 영상일수록 정확합니다</Text>
          <Text style={styles.infoText}>• 영상이 클수록 업로드 시간이 길어집니다</Text>
        </View>
      </ScrollView>

      <Pressable
        style={[styles.btn, (!video || uploading) && styles.disabled]}
        onPress={startAnalysis}
        disabled={!video || uploading}
      >
        {uploading ? (
          <View style={styles.btnRow}>
            <ActivityIndicator color={theme.text} />
            <Text style={styles.btnText}>영상 업로드 중... ({formatSize(video?.fileSize)})</Text>
          </View>
        ) : (
          <Text style={styles.btnText}>AI 영상 분석 시작</Text>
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
    padding: 22,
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

  videoBox: {
    width: '100%',
    height: 230,
    borderRadius: 26,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },

  uploadText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 16,
  },

  videoInfo: {
    alignItems: 'center',
    width: '100%',
  },

  videoName: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
    maxWidth: '90%',
  },

  videoMeta: {
    color: theme.subText,
    fontSize: 14,
    marginTop: 6,
  },

  changeText: {
    color: theme.accent,
    fontSize: 13,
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

  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.4)',
    backgroundColor: 'rgba(255,181,71,0.08)',
  },

  noticeText: {
    flex: 1,
    color: WARNING,
    fontSize: 14,
    lineHeight: 20,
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
    marginHorizontal: 22,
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
