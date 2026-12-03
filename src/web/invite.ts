/** 開通帳號後要傳給對方的邀請訊息（LINE、Email 都可以直接貼） */
export function inviteMessage(siteUrl: string, email: string): string {
  return `邀請你來「TDD 道場」練習用 TDD 的方式指揮 AI 開發！

網址：${siteUrl}
請用 Google 帳號登入，帳號是：${email}（已經幫你開通了）

不用寫程式，練的是思考：拆需求、寫測試案例、下指令給 AI、檢查 AI 的成果。
建議從第 1 題開始，每題約 25～35 分鐘，中途離開下次會從同一步繼續。
自己交卷後，就看得到其他人怎麼答。
網站一段時間沒人用會休眠，第一次打開要等幾秒。`;
}
