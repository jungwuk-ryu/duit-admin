import { API_BASE } from "./eventsClient";

/**
 * 관리자 로그인은 2단계다.
 * 1. 아이디·비밀번호 (+ 이 브라우저의 기기 토큰). 신뢰 기기면 바로 토큰을 받는다.
 * 2. 아니면 서버가 Discord 관리자 채널로 보낸 6자리 인증 코드를 확인하고 토큰과 기기 토큰을 받는다.
 * 기기 토큰은 이 브라우저를 30일 동안 신뢰 기기로 기억하게 한다.
 */

export interface LoginRequest {
  adminId: string;
  password: string;
}

// 신뢰 기기면 accessToken 을, 아니면 challengeToken 을 준다. 2단계 인증 전 서버는 accessToken 만 준다
interface LoginResponse {
  accessToken?: string | null;
  verificationRequired?: boolean;
  challengeToken?: string | null;
  expiresInSeconds?: number | null;
}

interface VerifyLoginCodeResponse {
  accessToken: string;
  deviceToken: string;
}

export type LoginResult =
  | { status: "authenticated"; accessToken: string }
  | { status: "verificationRequired"; challengeToken: string; expiresInSeconds: number };

/** 인증 시간이 지났거나 시도를 다 써서 아이디·비밀번호부터 다시 해야 하는 경우 */
export class LoginRestartRequiredError extends Error {}

const TOKEN_KEY = "admin_token";
const DEVICE_TOKEN_KEY_PREFIX = "admin_device_token:";
const DEFAULT_CODE_VALIDITY_SECONDS = 300;

export async function login({ adminId, password }: LoginRequest): Promise<LoginResult> {
  const response = await fetch(`${API_BASE}/api/v1/admin/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ adminId, password, deviceToken: getDeviceToken(adminId) }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "로그인에 실패했습니다."));
  }

  const data: LoginResponse = await response.json();
  if (data.verificationRequired && data.challengeToken) {
    return {
      status: "verificationRequired",
      challengeToken: data.challengeToken,
      expiresInSeconds: data.expiresInSeconds ?? DEFAULT_CODE_VALIDITY_SECONDS,
    };
  }
  if (data.accessToken) {
    return { status: "authenticated", accessToken: data.accessToken };
  }
  throw new Error("로그인 응답을 이해하지 못했습니다.");
}

/** 인증 코드를 확인하고 관리자 토큰을 돌려준다. 받은 기기 토큰은 이 브라우저에 남긴다 */
export async function verifyLoginCode(
  adminId: string,
  challengeToken: string,
  code: string
): Promise<string> {
  const response = await fetch(`${API_BASE}/api/v1/admin/auth/login/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ challengeToken, code }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response, "인증 코드를 확인하지 못했습니다.");
    // 서버가 처음부터 다시 로그인하라고 할 때 (시간 초과, 시도 소진, 이미 쓴 요청)
    if (response.status === 400 && message.includes("처음부터")) {
      throw new LoginRestartRequiredError(message);
    }
    throw new Error(message);
  }

  const data: VerifyLoginCodeResponse = await response.json();
  setDeviceToken(adminId, data.deviceToken);
  return data.accessToken;
}

export async function logout(): Promise<void> {
  // 관리자 토큰만 지운다. 기기 토큰은 남겨 다음 로그인에서 인증 코드를 건너뛴다
  localStorage.removeItem(TOKEN_KEY);
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

// 같은 브라우저를 여러 관리자가 써도 서로의 기기 토큰을 덮어쓰지 않도록 관리자 ID 별로 둔다
function getDeviceToken(adminId: string): string | null {
  return localStorage.getItem(DEVICE_TOKEN_KEY_PREFIX + adminId);
}

function setDeviceToken(adminId: string, deviceToken: string): void {
  localStorage.setItem(DEVICE_TOKEN_KEY_PREFIX + adminId, deviceToken);
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const body = JSON.parse(text);
    if (typeof body?.message === "string" && body.message) return body.message;
  } catch {
    // JSON 이 아닌 응답 (프록시 오류 페이지 등)
  }
  return `${fallback} (${response.status})`;
}

// 토큰 유효성 검증. 관리자 API 로 확인해야 관리자 토큰이 아닌 토큰(2단계 인증 전에 받은 토큰 등)을 걸러낸다
export async function validateToken(): Promise<boolean> {
  const token = getStoredToken();
  if (!token) {
    return false;
  }

  try {
    const res = await fetch(`${API_BASE}/api/v1/admins?page=0&size=1`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      credentials: "include",
    });

    if (res.status === 401 || res.status === 403) {
      // 만료됐거나 관리자 토큰이 아님: 다시 로그인한다
      localStorage.removeItem(TOKEN_KEY);
      return false;
    }

    return res.ok;
  } catch (error) {
    console.error("토큰 검증 실패:", error);
    localStorage.removeItem(TOKEN_KEY);
    return false;
  }
}
