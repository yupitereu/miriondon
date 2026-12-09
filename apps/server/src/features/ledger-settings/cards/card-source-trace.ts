export type CardSourceTrace = {
  searches: Array<{
    query: string;
    domains: string[];
    status: string;
    sourceUrls: string[];
    selectedUrls: string[];
    returnedUrls: string[];
    rawResponse?: string;
    decisions?: Array<{ url: string; returnedUrl: string | null; reason: string }>;
  }>;
  attempts: Array<{ url: string; outcome: string; result?: unknown }>;
  pages: Array<{ url: string; text: string; selectedForAi: boolean; origin?: 'ai_web_extract' }>;
};
