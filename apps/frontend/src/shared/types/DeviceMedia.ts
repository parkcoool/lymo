// 'onMediaDataChanged' 이벤트가 전달하는 데이터의 타입을 정의합니다.

export type DeviceMedia = {
  sessionKey: string;
  title: string;
  artist: string;
  manualOnly?: boolean;
  album: string | null;
  durationInSeconds: number;
  albumArtBase64?: string;
  albumTone?: string;
};
