export * from "@/types/result";

export interface PublishResultPayload {
  exam_id: string;
  class_id?: string;
  academic_year?: string;
  is_published: boolean;
  autoPostNotice?: boolean;
  sendResultSms?: boolean;
}
