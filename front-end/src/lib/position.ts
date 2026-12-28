import { t } from '@i18n';

export interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

const ERRORS: Record<number, string> = {
  1: t('Hãy cho phép trình duyệt truy cập vị trí rồi thử lại.'),
  2: t('Chưa xác định được vị trí. Hãy bật GPS trên thiết bị rồi thử lại.'),
  3: t('Lấy vị trí quá lâu. Hãy ra khu vực thoáng rồi thử lại.'),
};

// GPS chỉ lấy tại lúc mở màn Onsite và lúc bấm chấm công, không theo dõi liên tục (đề cương mục 3.3).
// Trình duyệt chỉ cấp vị trí cho trang HTTPS, nên báo riêng để người dùng không tưởng lỗi do quyền.
export function readPosition() {
  return new Promise<GeoPosition>((resolve, reject) => {
    if (!window.isSecureContext) return reject(new Error(t('Trang cần mở bằng HTTPS mới lấy được vị trí. Hãy báo quản trị hệ thống.')));
    if (!navigator.geolocation) return reject(new Error(t('Thiết bị này không hỗ trợ lấy vị trí.')));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (error) => reject(new Error(ERRORS[error.code] ?? ERRORS[2])),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
