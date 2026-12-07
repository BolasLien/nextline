// NX-230（CASA 1.1.1 Verification 2.4）：設定密碼時擋常見密碼。只用內建清單與規則，不連外部服務。
// 清單是公開常見密碼排行裡 12 字元以上（密碼最短 12 字）的代表，比對前轉小寫、去掉空白。
const COMMON = new Set([
  'password1234', 'password12345', 'password123456', 'passwordpassword', 'password1234!',
  'p@ssw0rd1234', 'p@ssword1234', 'passw0rd1234', 'mypassword123', 'changeme1234', 'letmein12345',
  'iloveyou1234', 'iloveyou123456', 'qwerty123456', 'qwertyuiop12', 'qwertyuiopasdf', 'qwertyuiopasdfgh',
  '1q2w3e4r5t6y', '1qaz2wsx3edc', 'q1w2e3r4t5y6', 'zaq12wsxcde3', 'asdfghjkl123', 'zxcvbnm12345',
  'abc123456789', 'abcd12345678', 'abcdefghijkl', 'admin1234567', 'administrator', 'welcome12345',
  'football1234', 'baseball1234', 'superman1234', 'sunshine1234', 'princess1234', 'starwars1234',
  'trustno11234', 'monkey123456', 'dragon123456', 'master123456', 'nextline1234', 'nextlinepassword',
]);

// 同一段重複組成（aaaaaaaaaaaa、abcabcabcabc、123412341234）或連續遞增／遞減（123456789012、abcdefghijkl）。
function trivial(value: string): boolean {
  if (/^(.{1,4})\1+$/.test(value)) return true;
  const codes = Array.from(value, (c) => c.codePointAt(0) ?? 0);
  const steps = codes.slice(1).map((code, i) => code - (codes[i] ?? 0));
  return steps.every((step) => step === 1 || step === -9) || steps.every((step) => step === -1 || step === 9);
}

export function commonPassword(password: string): boolean {
  const value = password.toLowerCase().replace(/\s+/g, '');
  return COMMON.has(value) || trivial(value);
}
