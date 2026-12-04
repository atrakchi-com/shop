// إعدادات موقع المتجر (قيم عامة غير سرية)
window.SHOP_CONFIG = {
  SUPABASE_URL: "https://dktdatxqjanqjwjgfbbm.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_BpTqiInxRkNv5DBW1GhGYA_ugsxEsmT",
  // رابط دالة استقبال الطلب (Edge Function: shop-order)
  ORDER_URL: "https://dktdatxqjanqjwjgfbbm.supabase.co/functions/v1/shop-order",
  // مفتاح موقع Cloudflare Turnstile (اختياري). اتركه فارغاً لتعطيل التحقق، وإن وضعته ضع السر TURNSTILE_SECRET في Supabase.
  TURNSTILE_SITEKEY: "0x4AAAAAAGfwTCk8nX_vS_cL",
  PAGE_SIZE: 24
};
