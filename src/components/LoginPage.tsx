import React, { useEffect, useRef, useState } from "react";
import {
  login,
  verifyLoginCode,
  LoginRestartRequiredError,
} from "../api/authClient";

interface Props {
  onAuthenticated: (accessToken: string) => void;
}

// 인증 코드 확인을 기다리는 로그인
interface Challenge {
  token: string;
  expiresAt: number;
}

const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: "8px",
  fontWeight: "500",
  color: "#374151",
  fontSize: "14px",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontSize: "16px",
};

const codeInputStyle: React.CSSProperties = {
  ...inputStyle,
  height: "52px",
  fontSize: "24px",
  letterSpacing: "8px",
  textAlign: "center",
};

const errorStyle: React.CSSProperties = {
  color: "#dc2626",
  fontSize: "14px",
  marginBottom: "16px",
  padding: "8px 12px",
  background: "#fef2f2",
  border: "1px solid #fecaca",
  borderRadius: "6px",
};

const submitStyle: React.CSSProperties = {
  width: "100%",
  height: "44px",
  fontSize: "16px",
  fontWeight: "600",
};

function formatSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function LoginPage({ onAuthenticated }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const codeInputRef = useRef<HTMLInputElement>(null);

  const secondsLeft = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000))
    : 0;
  const expired = challenge !== null && secondsLeft === 0;

  // 인증 코드 남은 시간
  useEffect(() => {
    if (!challenge) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  useEffect(() => {
    if (challenge) codeInputRef.current?.focus();
  }, [challenge]);

  // 아이디·비밀번호를 보낸다. 신뢰 기기면 바로 로그인하고, 아니면 인증 코드 단계로 간다
  const requestLogin = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await login({ adminId: username.trim(), password });
      if (result.status === "authenticated") {
        onAuthenticated(result.accessToken);
        return;
      }
      setCode("");
      setChallenge({
        token: result.challengeToken,
        expiresAt: Date.now() + result.expiresInSeconds * 1000,
      });
    } catch (err: any) {
      setError(err.message || "로그인에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError("아이디와 비밀번호를 입력해주세요.");
      return;
    }
    await requestLogin();
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    if (expired) {
      setError("인증 시간이 지났습니다. 코드를 다시 받아 주세요.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("인증 코드는 숫자 6자리입니다.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const accessToken = await verifyLoginCode(username.trim(), challenge.token, code);
      onAuthenticated(accessToken);
    } catch (err: any) {
      if (err instanceof LoginRestartRequiredError) {
        // 이 요청으로는 더 확인할 수 없다. 로그인 버튼을 다시 누르면 새 코드를 받는다
        setChallenge(null);
        setCode("");
        setError(err.message);
      } else {
        setError(err.message || "인증 코드를 확인하지 못했습니다.");
        setCode("");
        codeInputRef.current?.focus();
      }
    } finally {
      setLoading(false);
    }
  };

  const backToPassword = () => {
    setChallenge(null);
    setCode("");
    setPassword("");
    setError("");
  };

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: "16px",
          padding: "40px",
          width: "400px",
          maxWidth: "calc(100vw - 32px)",
          boxSizing: "border-box",
          boxShadow:
            "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <h1
            style={{
              fontSize: "28px",
              fontWeight: "700",
              color: "#1f2937",
              margin: "0 0 8px 0",
            }}
          >
            Du it! Admin
          </h1>
          <p
            style={{
              color: "#6b7280",
              fontSize: "14px",
              margin: 0,
            }}
          >
            {challenge ? "인증 코드 확인" : "관리자 로그인"}
          </p>
        </div>

        {challenge ? (
          <form onSubmit={handleCodeSubmit}>
            <p
              style={{
                color: "#374151",
                fontSize: "14px",
                margin: "0 0 20px 0",
                wordBreak: "keep-all",
              }}
            >
              Discord 관리자 채널로 보낸 6자리 인증 코드를 입력하세요. 확인하면
              이 브라우저는 30일 동안 인증 코드 없이 로그인합니다.
            </p>

            <div style={{ marginBottom: "8px" }}>
              <label style={labelStyle} htmlFor="login-code">
                인증 코드
              </label>
              <input
                id="login-code"
                ref={codeInputRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) =>
                  // 붙여 넣은 "123 456" 같은 값도 받도록 숫자만 남긴 뒤 6자리로 자른다 (maxLength 는 거르기 전에 잘라 버린다)
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="input"
                style={codeInputStyle}
                placeholder="000000"
                disabled={loading}
              />
            </div>

            <div
              style={{
                fontSize: "13px",
                color: expired ? "#dc2626" : "#6b7280",
                marginBottom: "16px",
                textAlign: "right",
              }}
            >
              {expired
                ? "인증 시간이 지났습니다. 코드를 다시 받아 주세요."
                : `남은 시간 ${formatSeconds(secondsLeft)}`}
            </div>

            {error && <div style={errorStyle}>{error}</div>}

            <button
              type="submit"
              className="btn primary"
              style={submitStyle}
              disabled={loading || expired}
            >
              {loading ? "확인 중..." : "확인"}
            </button>

            <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={requestLogin}
                disabled={loading}
              >
                코드 다시 받기
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={backToPassword}
                disabled={loading}
              >
                처음으로
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit}>
            <div style={{ marginBottom: "20px" }}>
              <label style={labelStyle} htmlFor="login-username">
                아이디
              </label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="input"
                style={inputStyle}
                placeholder="아이디를 입력하세요"
                autoComplete="username"
                disabled={loading}
              />
            </div>

            <div style={{ marginBottom: "24px" }}>
              <label style={labelStyle} htmlFor="login-password">
                비밀번호
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
                style={inputStyle}
                placeholder="비밀번호를 입력하세요"
                autoComplete="current-password"
                disabled={loading}
              />
            </div>

            {error && <div style={errorStyle}>{error}</div>}

            <button
              type="submit"
              className="btn primary"
              style={submitStyle}
              disabled={loading}
            >
              {loading ? "로그인 중..." : "로그인"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
