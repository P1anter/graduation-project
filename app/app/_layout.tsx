import { Stack } from 'expo-router';
import theme from '../constants/theme';

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.bg },
        headerTintColor: theme.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: theme.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="upload" options={{ title: '업로드' }} />
      <Stack.Screen name="loading" options={{ headerShown: false }} />
      <Stack.Screen name="result" options={{ title: '분석 결과' }} />
      <Stack.Screen name="report" options={{ title: 'AI 리포트' }} />
      <Stack.Screen name="batch-upload" options={{ title: '여러 장 업로드' }} />
      <Stack.Screen name="batch-loading" options={{ headerShown: false }} />
      <Stack.Screen name="batch-result" options={{ title: '여러 장 분석 결과' }} />
      <Stack.Screen name="video-upload" options={{ title: '영상 업로드' }} />
      <Stack.Screen name="video-loading" options={{ headerShown: false }} />
      <Stack.Screen name="video-result" options={{ title: '영상 분석 결과' }} />
      <Stack.Screen name="photo-edit" options={{ title: '사진 확인' }} />
    </Stack>
  );
}