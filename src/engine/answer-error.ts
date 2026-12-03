/** 使用者送來的答案不合理（格式錯、選了不存在的選項……）；後端回 400 */
export class AnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnswerError";
  }
}
