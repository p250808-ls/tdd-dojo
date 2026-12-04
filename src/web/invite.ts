/** 開通帳號後要傳給對方的邀請訊息（LINE、Email 都可以直接貼） */
export function inviteMessage(siteUrl: string, email: string): string {
  return `邀請你來「Vibe Coding 道場」練習指揮 AI 開發！

網址：${siteUrl}
請用 Google 帳號登入，帳號是：${email}（已經幫你開通了）

不用寫程式，練的是整套思考：從需求、使用者流程、驗收條件，到用 TDD 指揮 AI、檢查 AI 的成果。
請從最上面的「先看全貌」開始：跟著流程圖把一個功能完整走一遍，
再進「TDD 基礎」和「從畫面到測試」一段一段練。
每題約 25～40 分鐘，中途離開下次會從同一步繼續。
自己交卷後，就看得到其他人怎麼答。
網站一段時間沒人用會休眠，第一次打開要等幾秒。`;
}
