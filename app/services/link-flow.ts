import { router } from 'expo-router';
import { UrlAnalysis } from './api';
import { saveBatchImages } from './batch-store';

// 링크 분석 응답(/predict_url) → 알맞은 진행 화면
// - image: 사진 한 장 분석 / video: 영상 분석
// - batch: 인스타그램 여러 장 게시물 → 사진마다 따로 분석 (썸네일은 서버가 알려 준 작은 사진 주소)
export const openUrlAnalysis = (response: UrlAnalysis) => {
  if (response.kind === 'video' && response.video_id) {
    router.push({ pathname: '/video-loading', params: { videoId: response.video_id } });
  } else if (response.kind === 'batch' && response.batch_id) {
    saveBatchImages(response.batch_id, response.thumbs ?? []);
    router.push({ pathname: '/batch-loading', params: { batchId: response.batch_id } });
  } else if (response.job_id) {
    router.push({ pathname: '/loading', params: { imageUri: response.media_url, jobId: response.job_id } });
  }
};

// 링크 분석 오류 → 화면에 보여 줄 문구 (서버가 보낸 안내는 그대로, 연결 실패 등은 공통 문구)
export const linkErrorMessage = (error: unknown) =>
  error instanceof Error && !(error instanceof TypeError) && !error.message.startsWith('서버 오류')
    ? error.message
    : '서버 연결 중 문제가 발생했습니다.';
