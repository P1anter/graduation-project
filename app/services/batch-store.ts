// 여러 장 분석: batchId → 선택한 사진 URI 목록 (앱 메모리에만 보관)
// 사진 경로 목록을 화면 파라미터(URL)로 넘기면 경로에 '%' 같은 문자가 있을 때 깨질 수 있어
// 화면 사이에는 batchId 만 넘기고, 사진 목록은 여기서 꺼내 씀
const batchImages = new Map<string, string[]>();

export const saveBatchImages = (batchId: string, imageUris: string[]) => {
  batchImages.set(batchId, imageUris);
};

// 앱을 다시 시작했거나 웹에서 새로고침한 경우 빈 배열 (결과는 서버에서 다시 받아 표시)
export const getBatchImages = (batchId?: string): string[] =>
  (batchId && batchImages.get(batchId)) || [];
