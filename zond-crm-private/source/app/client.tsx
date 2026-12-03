import React, {useCallback, useEffect, useState, type FormEvent} from "react";
import {createRoot} from "react-dom/client";
import Workspace, {type SessionData} from "./workspace";
import "./globals.css";
import "./login.css";

async function api(path: string, body?: object) {
  const r = await fetch("/api/" + path, {cache: "no-store", ...(body && {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)
  })});
  const result = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(result.error || "Сервис временно недоступен."), {status: r.status});
  return result;
}
function App() {
  const [session,setSession] = useState<SessionData|null>(null);
  const [step,setStep] = useState<"loading"|"email"|"code"|"error">("loading");
  const [email,setEmail] = useState(""), [code,setCode] = useState("");
  const [challenge,setChallenge] = useState(""), [waiting,setWaiting] = useState(false);
  const [error,setError] = useState(""), [retryAt,setRetryAt] = useState(0), [now,setNow] = useState(Date.now());
  const expired = useCallback(() => {
    setSession(null); setStep("email"); setChallenge(""); setCode(""); setError("");
  }, []);
  const load = useCallback(async () => {
    try {
      const current = await api("workspace"); setSession(current); setError("");
    } catch (e: any) {
      if (e.status === 401) expired();
      else {setStep("error"); setError(e.message);}
    }
  }, [expired]);
  useEffect(() => {void load();}, [load]);
  useEffect(() => {
    if (step !== "code" || retryAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now()); if (Date.now() >= retryAt) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [step,retryAt]);
  async function send() {
    setWaiting(true); setError("");
    try {
      const r = await api("auth/request",{email});
      setChallenge(r.challenge); setCode(""); setStep("code"); setNow(Date.now()); setRetryAt(Date.now()+60000);
      if (r.cooldown) setError("Код уже отправлен. Используйте предыдущее письмо или подождите минуту.");
    } catch(e: any) {setError(e.message);} finally {setWaiting(false);}
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); if (waiting) return;
    if (step === "email") {await send(); return;}
    setWaiting(true); setError("");
    try {await api("auth/verify",{email,challenge,code}); await load();}
    catch(e:any){setError(e.message);} finally {setWaiting(false);}
  }
  async function logout(){
    try {await api("auth/logout",{}); expired();}
    catch(e:any){setError(e.message);}
  }
  if (session) return <>{error && <div role="alert" className="loginError">{error}</div>}<Workspace initial={session} onLogout={logout} onExpired={expired}/></>;
  const remaining = Math.max(0,Math.ceil((retryAt-now)/1000));
  return <main className="authPage"><section className="authBox">
    <img src="/brand/zond.svg" alt="ZOND" width="118"/>
    <h1>{step === "code" ? "Код из письма" : "Вход в CRM"}</h1>
    {step === "loading" ? <p role="status">Загрузка…</p> : step === "error" ? <><p role="alert">{error}</p><button className="authSubmit" onClick={load}>Повторить</button></> :
    <form onSubmit={submit}>
      <p>{step === "email" ? "Введите email, который указан в разделе «Команда»." : <>Если у <strong>{email}</strong> есть доступ, письмо с кодом придёт на этот адрес. Код действует 10 минут.</>}</p>
      {step === "email" ? <label>Email<input type="email" autoComplete="email" required maxLength={254} placeholder="name@zond.agency" value={email} onChange={e=>setEmail(e.target.value)} /></label> :
      <label>Одноразовый код<input key="otp" type="text" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}/></label>}
      {error && <p className="loginError" role="alert">{error}</p>}
      <button className="authSubmit" disabled={waiting}>{waiting ? "Подождите…" : step === "email" ? "Получить код" : "Войти"}</button>
      {step === "code" && <div className="authLinks"><button type="button" disabled={waiting || remaining > 0} onClick={send}>{remaining ? "Повторно через "+remaining+" с" : "Отправить ещё раз"}</button><button type="button" disabled={waiting} onClick={expired}>Изменить email</button></div>}
    </form>}
  </section></main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
