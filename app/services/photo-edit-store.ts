import { router } from 'expo-router';

// 사진 확인·자르기 화면(/photo-edit)에 넘길 요청
// - confirm: 촬영 직후 확인 화면 ([다시 촬영] [자르기] [confirmLabel])
// - crop   : 바로 자르기 화면 (갤러리 사진을 원할 때만 자를 때)
// 사진 경로를 화면 파라미터(URL)로 넘기지 않고 앱 메모리로 전달 (경로에 '%' 등이 있으면 깨질 수 있음)
export type PhotoEditRequest = {
  uri: string;
  mode: 'confirm' | 'crop';
  confirmLabel?: string; // 확인 화면의 마지막 버튼 이름 (기본: 분석하기)
  onDone: (uri: string) => void; // 최종 사진(자른 경우 자른 사진)을 돌려받음
};

let current: PhotoEditRequest | null = null;

export const openPhotoEditor = (request: PhotoEditRequest) => {
  current = request;
  router.push('/photo-edit');
};

export const getPhotoEditRequest = () => current;
