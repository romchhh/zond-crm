export const channelPaths = {
  Сайт: "site",
  Telegram: "telegram",
  Instagram: "instagram",
  Почта: "email",
  Телефон: "phone",
} as const;
export type Channel = keyof typeof channelPaths;
export const channelNames = Object.keys(channelPaths) as Channel[];
export const channelHelp: Record<Channel, string> = {
  Сайт: "В серверном обработчике формы отправляйте заявку на /site с Bearer SITE_SECRET. Для прямой передачи в CRM используйте /api/intake и ключ канала.",
  Telegram:
    "Укажите адрес /telegram как webhook бота. Передайте TELEGRAM_SECRET как secret_token. Для бизнес-аккаунта укажите TELEGRAM_BUSINESS_USER_ID в настройках приёмника.",
  Instagram:
    "Для профессионального аккаунта укажите callback /instagram в Meta и подпишитесь на messages. Приёмнику нужны META_APP_SECRET, META_VERIFY_TOKEN и INSTAGRAM_ACCOUNT_ID.",
  Почта:
    "Для Gmail (zond.agency@gmail.com) поставьте Google Apps Script из docs/examples/gmail-to-crm.gs — он шлёт письма на /api/intake. Альтернатива: Postmark inbound → Worker /email (Basic inbound:EMAIL_SECRET). Это отдельный канал от отправки кодов входа.",
  Телефон:
    "Ringostat Webhooks 2.0: Після дзвінка → POST https://crm.zond.agency/api/ringostat?token=<ключ Телефон> (+ Authorization Bearer); тіло call_id, caller, type, status, date, billsec, record_link — значення зі списку змінних, не підписи (див. docs/RINGOSTAT-INTAKE.md).",
};
export type ChannelRow = {
  source: Channel;
  enabled: number;
  account: string;
  relay: string;
  rev: number;
};
export type KeyRow = {
  id: string;
  name: string;
  source: Channel;
  created: string;
  used: string | null;
  revoked: string | null;
};
export type SettingsData = {
  channels: ChannelRow[];
  keys: KeyRow[];
  activity: { source: Channel; lastEvent: string; total: number }[];
  legacy: boolean;
  privateSite: boolean;
};
