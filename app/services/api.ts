import Constants from "expo-constants";
import { Platform } from "react-native";

const API_PORT = 8000;

// 서버 주소 결정 순서
// 1) .env 의 EXPO_PUBLIC_API_URL (ngrok 등 고정 주소를 쓸 때)
// 2) 자동: 앱을 띄운 PC(Expo 개발 서버)의 IP + 8000 포트 → IP가 바뀌어도 수정 불필요
const resolveBaseUrl = () => {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, "");

  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `http://${window.location.hostname}:${API_PORT}`;
  }

  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:${API_PORT}`;
};

export const BASE_URL = resolveBaseUrl();

// 서버 연결 상태 확인 (/health). 시간 안에 응답이 없으면 연결 안 됨으로 처리
export const checkServerHealth = async (timeoutMs = 5000): Promise<boolean> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${BASE_URL}/health`, {
      headers: { "ngrok-skip-browser-warning": "true" },
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const data = await response.json();
    return data.status === "ok" && data.model_loaded === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

export const uploadImageToServer = async (imageUri: string) => {
  const formData = new FormData();

  if (Platform.OS === "web") {
    // 웹에서는 {uri, name, type} 객체가 파일로 전송되지 않으므로 Blob으로 변환
    const blob = await (await fetch(imageUri)).blob();
    formData.append("file", blob, "upload.jpg");
  } else {
    formData.append("file", {
      uri: imageUri,
      name: "upload.jpg",
      type: "image/jpeg",
    } as any);
  }

  const response = await fetch(`${BASE_URL}/predict`, {
    method: "POST",
    headers: { "ngrok-skip-browser-warning": "true" },
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }

  return await response.json();
};

// ── 여러 장 분석 (서버 /predict_batch, /batch/{batch_id}) ─────────────────────

export const BATCH_MAX_FILES = 10;

// 한 장 분석 결과. /result/{job_id} 응답과 /batch/{batch_id} 의 items[] 가 같은 형식
export type AnalysisResult = {
  status: "pending" | "processing" | "done" | "failed";
  label?: "fake" | "real";
  result_title?: string;
  result_color?: string;
  fake_probability?: number;
  baseline_fake_probability?: number;
  detail_fake_probability?: number;
  summary?: string;
  reasons?: string[];
  llm_explanation?: string;
  face_detected?: boolean;
  error?: string;
  // ── 부가 정보 (서버 server_features.py) ──
  model_label?: "fake" | "real"; // 모델만의 판정 (히트맵 표시 기준)
  // c2pa = 서명된 출처 정보(C2PA), metadata = 서명 없는 AI 생성 표시(XMP·PNG·EXIF)로 가짜 판정
  verdict_basis?: "model" | "c2pa" | "metadata";
  metadata?: MediaMetadata;
  evidence?: EvidenceTag[];
  source?: SourceInfo;
  // ?images=1 로 조회했을 때만 (data URI)
  preview_image?: string;
  face_image?: string;
  heatmap_image?: string;
};

export type C2paInfo = {
  found: boolean;
  ai_generated?: boolean;
  ai_edited?: boolean;
  source_type?: string | null;
  source_label?: string;
  generator?: string | null;
  vendor?: string | null; // 만든 회사 (OpenAI, Google 등)
  issuer?: string | null;
  signed_at?: string | null;
  signature_valid?: boolean;
};

// 서명 없는 AI 생성 표시 (XMP·PNG 생성 설정·EXIF). C2PA 와 달리 지우거나 바꾸기 쉬움
export type AiMarks = {
  found: boolean;
  ai_generated?: boolean;
  ai_edited?: boolean;
  source_type?: string | null;
  source_label?: string;
  generator?: string | null;
  vendor?: string | null;
  where?: string; // XMP / PNG 생성 설정 / PNG 텍스트 / EXIF / EXIF 생성 설정
};

// 모델 대신 파일의 출처 정보(C2PA 또는 메타데이터의 AI 생성 표시)로 가짜 판정했는지
export const isProvenanceVerdict = (result?: Pick<AnalysisResult, "verdict_basis"> | null) =>
  result?.verdict_basis === "c2pa" || result?.verdict_basis === "metadata";

export type MediaMetadata = {
  format?: string | null;
  width?: number;
  height?: number;
  file_size?: number;
  exif?: {
    make?: string;
    model?: string;
    software?: string;
    datetime?: string;
    datetime_original?: string;
  };
  c2pa?: C2paInfo;
  ai_marks?: AiMarks;
};

// 판정 근거 태그. level: fake(가짜 쪽 근거) / real(진짜 쪽 근거) / warn(주의) / info(참고)
export type EvidenceTag = {
  key: string;
  label: string;
  level: "fake" | "real" | "warn" | "info";
  description: string;
};

export type SourceInfo = {
  type: "upload" | "url";
  url?: string;
  media_url?: string;
  page_url?: string | null;
  page_title?: string | null;
  site?: string | null; // instagram
  notice?: string | null; // 서버 안내 (예: 릴스는 대표 이미지로 분석)
};

export type BatchItem = AnalysisResult & { index: number; filename?: string };

export type BatchStatus = {
  batch_id: string;
  status: "pending" | "processing" | "done";
  total: number;
  done: number;
  items: BatchItem[];
  // 인스타그램 여러 장 게시물을 링크로 분석한 경우
  page_title?: string;
  page_url?: string;
  notice?: string | null;
};

const NGROK_HEADER = { "ngrok-skip-browser-warning": "true" };

export const isWebLink = (uri: string) => /^https?:\/\//i.test(uri);

// 사진 파일과 링크(http 주소)를 함께 보냄. 서버는 파일 → 링크 순서로 처리하므로
// 그 순서대로 정렬한 목록(orderedUris)을 돌려줘서 결과 번호와 사진을 맞출 수 있게 함
export const uploadImagesBatch = async (
  imageUris: string[]
): Promise<{ batch_id: string; total: number; orderedUris: string[] }> => {
  const formData = new FormData();
  const files = imageUris.filter((uri) => !isWebLink(uri));
  const links = imageUris.filter(isWebLink);

  for (let i = 0; i < files.length; i++) {
    const name = `upload_${i + 1}.jpg`;
    if (Platform.OS === "web") {
      // 웹에서는 {uri, name, type} 객체가 파일로 전송되지 않으므로 Blob으로 변환
      const blob = await (await fetch(files[i])).blob();
      formData.append("files", blob, name);
    } else {
      formData.append("files", { uri: files[i], name, type: "image/jpeg" } as any);
    }
  }
  links.forEach((url) => formData.append("urls", url));

  const response = await fetch(`${BASE_URL}/predict_batch`, {
    method: "POST",
    headers: NGROK_HEADER,
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }

  return { ...(await response.json()), orderedUris: [...files, ...links] };
};

// 서버가 다시 시작되어 작업이 사라졌으면 null
export const fetchBatchStatus = async (batchId: string): Promise<BatchStatus | null> => {
  const response = await fetch(`${BASE_URL}/batch/${batchId}`, { headers: NGROK_HEADER });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }
  return await response.json();
};

// 한 장 결과 조회 (여러 장 결과 화면의 "다시 시도" 에서 사용). 작업이 없으면 null
// withImages 면 미리보기·얼굴·히트맵 이미지 포함 (상세 결과 화면용)
export const fetchJobResult = async (
  jobId: string,
  withImages = false
): Promise<AnalysisResult | null> => {
  const response = await fetch(`${BASE_URL}/result/${jobId}${withImages ? "?images=1" : ""}`, {
    headers: NGROK_HEADER,
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }
  return await response.json();
};

// 여러 장 분석 중 한 장의 결과 (상세 결과 화면용)
export const fetchBatchItem = async (
  batchId: string,
  index: number,
  withImages = false
): Promise<BatchItem | null> => {
  const response = await fetch(
    `${BASE_URL}/batch/${batchId}/items/${index}${withImages ? "?images=1" : ""}`,
    { headers: NGROK_HEADER }
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }
  return await response.json();
};

// 서버가 보낸 안내 문구(detail)가 있으면 그 문구로, 없으면 "서버 오류 코드"로 오류 생성
const errorFrom = async (response: Response) => {
  const detail = await response
    .json()
    .then((data) => data?.detail)
    .catch(() => null);
  return new Error(typeof detail === "string" ? detail : `서버 오류 ${response.status}`);
};

// ── 링크 분석 (서버 /predict_url): 서버가 주소에서 이미지·영상을 받아 분석 ─────────
export type UrlAnalysis = {
  kind: "image" | "video" | "batch";
  job_id?: string; // kind = image
  video_id?: string; // kind = video
  batch_id?: string; // kind = batch (인스타그램 여러 장 게시물 → 사진마다 분석)
  total?: number;
  thumbs?: string[]; // kind = batch: 진행 화면에 보여 줄 작은 사진 주소
  media_url: string; // 실제로 받은 이미지·영상 주소 (웹페이지면 대표 이미지 주소)
  page_title?: string | null;
  notice?: string | null;
};

// 복사한 글에서 첫 번째 링크만 꺼냄 (공유 문구에 설명이 붙어 있어도 링크만 사용)
export const extractLink = (text?: string | null) =>
  text?.match(/https?:\/\/[^\s"'<>]+/i)?.[0].replace(/[.,!?)\]]+$/, "") ?? null;

// single: 인스타그램 여러 장·영상 게시물도 사진 한 장으로 분석 (여러 장 결과의 "다시 시도")
export const analyzeUrl = async (url: string, single = false): Promise<UrlAnalysis> => {
  const response = await fetch(`${BASE_URL}/predict_url`, {
    method: "POST",
    headers: { ...NGROK_HEADER, "Content-Type": "application/json" },
    body: JSON.stringify({ url, single }),
  });

  if (!response.ok) {
    throw await errorFrom(response);
  }
  return await response.json();
};

// ── 영상 분석 (서버 /predict_video, /video/{video_id}) ─────────────────────────

export const VIDEO_MAX_SEC = 30;
export const URL_VIDEO_MAX_SEC = 180; // 링크 영상은 거절하지 않고 앞 3분만 분석

// 영상에서 뽑은 장면 하나의 결과
export type VideoFrame = {
  index: number;
  frame_no: number;
  time_sec: number;
  status: AnalysisResult["status"];
  label?: "fake" | "real";
  fake_probability?: number;
  baseline_fake_probability?: number;
  detail_fake_probability?: number;
  face_detected?: boolean;
  error?: string;
  thumbnail?: string; // images=1 로 조회했을 때만 (data URI)
};

// 영상 전체 결과. 종합 판정 필드는 사진 결과(AnalysisResult)와 같은 이름
export type VideoStatus = Omit<AnalysisResult, "status"> & {
  video_id: string;
  status: "pending" | "processing" | "done" | "failed";
  total: number;
  done: number;
  duration_sec: number;
  analyzed_sec?: number; // 장면을 뽑은 구간 (긴 링크 영상은 앞부분만)
  fps: number;
  frame_count: number;
  width: number;
  height: number;
  frames: VideoFrame[];
  analyzed_frames?: number;
  used_frames?: number;
  fake_frames?: number;
  key_frame_index?: number;
  // images=1 로 조회했을 때만 (data URI)
  key_frame_image?: string;
  key_face_image?: string; // 가장 의심되는 장면의 얼굴 (히트맵 비교용)
  key_heatmap_image?: string; // 같은 얼굴 위에 의심 영역 지도를 겹친 이미지
};

export const uploadVideo = async (
  videoUri: string,
  mimeType?: string | null
): Promise<{ video_id: string; total: number; duration_sec: number }> => {
  const type = mimeType || "video/mp4";
  const name = type.includes("quicktime") ? "upload.mov" : "upload.mp4";
  const formData = new FormData();

  if (Platform.OS === "web") {
    // 웹에서는 {uri, name, type} 객체가 파일로 전송되지 않으므로 Blob으로 변환
    const blob = await (await fetch(videoUri)).blob();
    formData.append("file", blob, name);
  } else {
    formData.append("file", { uri: videoUri, name, type } as any);
  }

  const response = await fetch(`${BASE_URL}/predict_video`, {
    method: "POST",
    headers: NGROK_HEADER,
    body: formData,
  });

  if (!response.ok) {
    // 서버 안내 문구(예: 30초 초과, 읽을 수 없는 영상)를 그대로 보여줌
    throw await errorFrom(response);
  }

  return await response.json();
};

// 진행 상황·결과 조회. withImages 면 장면 썸네일과 가장 의심되는 장면 이미지 포함. 작업이 없으면 null
export const fetchVideoStatus = async (
  videoId: string,
  withImages = false
): Promise<VideoStatus | null> => {
  const response = await fetch(`${BASE_URL}/video/${videoId}${withImages ? "?images=1" : ""}`, {
    headers: NGROK_HEADER,
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`서버 오류 ${response.status}`);
  }
  return await response.json();
};
