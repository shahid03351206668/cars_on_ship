// Questions about a vehicle. Server side: cars_on_ship/ad_questions.py.

import { fetchAPIAuth, fetchAPIAuthPost } from "./vehicles"

export interface AdQuestion {
  name: string
  question: string
  asker_name: string
  asked_on: string
  answer: string | null
  answered_by_name: string | null
  /** e.g. "within 2 days" */
  answered_within: string | null
}

export interface AdQuestionsPage {
  items: AdQuestion[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface SellerEnquiry {
  name: string
  ad: string
  question: string
  answer: string | null
  answered_on: string | null
  creation: string
  asker_name: string
  make?: string
  model?: string
  year?: number
  price?: number
  image?: string | null
}

export const MAX_QUESTION_LENGTH = 300

// Public — works for guests too.
export const getAdQuestions = (ad: string, page = 1) =>
  fetchAPIAuth<AdQuestionsPage>("cars_on_ship.ad_questions.get_ad_questions", {
    ad,
    page: String(page),
  })

export const askQuestion = (ad: string, question: string) =>
  fetchAPIAuthPost<{ name: string }>("cars_on_ship.ad_questions.ask_question", { ad, question })

export const answerQuestion = (name: string, answer: string) =>
  fetchAPIAuthPost("cars_on_ship.ad_questions.answer_question", { name, answer })

export const getSellerEnquiries = (status: "all" | "answered" | "unanswered" = "all") =>
  fetchAPIAuth<SellerEnquiry[]>("cars_on_ship.ad_questions.get_seller_enquiries", { status })
