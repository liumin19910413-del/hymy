export const AI_MEMBER_SYSTEM_URL = "https://hengyi.meimeifa.com";

type LoginIdentity = {
  token?: string;
  accessToken?: string;
  zoneId?: string | number;
};

export function createAiMemberSystemLoginUrl(_identity: LoginIdentity) {
  return AI_MEMBER_SYSTEM_URL;
}
