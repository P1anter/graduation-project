import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, ImageStyle, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import theme from '../constants/theme';
import { isWebLink } from '../services/api';

// 썸네일: 링크(기사·SNS 페이지 주소 등)처럼 이미지로 못 그리면 아이콘으로 대신 표시
export default function SafeThumb({
  uri,
  style,
  iconSize = 24,
}: {
  uri?: string;
  style: StyleProp<ImageStyle>;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);

  if (!uri || failed) {
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.placeholder]}>
        <Ionicons
          name={uri && isWebLink(uri) ? 'link-outline' : 'image-outline'}
          size={iconSize}
          color={theme.subText}
        />
      </View>
    );
  }

  return <Image source={{ uri }} style={style} onError={() => setFailed(true)} />;
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.card2,
  },
});
