// 阅读器共用类型
export interface ReaderJump {
  chapterId?: string
  offset?: number
  page?: number
  nonce: number
}

export interface ReaderState {
  kind: 'flow' | 'pdf' | 'cbz'
  chapterIndex: number
  chapterId: string
  chapterTitle: string
  /** 当前页（0 开始） */
  page: number
  pageCount: number
  /** 当前页起始处的章内字偏移（PDF/CBZ 即页序号） */
  offset: number
  percent: number
  excerpt: string
}
