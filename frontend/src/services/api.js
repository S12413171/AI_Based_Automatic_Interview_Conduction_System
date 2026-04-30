import axios from "axios";

export const API_BASE_URL = "http://127.0.0.1:5000";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }
    const message =
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      "Request failed";
    return Promise.reject(new Error(message));
  }
);

const withData = (response) => response.data?.data ?? null;
const getCandidateSubmissionsByInterview = (interviewId) =>
  api.get(`/candidate/submissions/${interviewId}`).then(withData);

export const authApi = {
  login: (payload) => api.post("/login", payload).then(withData),
  register: (payload) => api.post("/register", payload).then(withData),
};

export const adminApi = {
  dashboard: () => api.get("/admin/dashboard"),
  getUsers: (params) => api.get("/admin/users", { params }),
  deleteUser: (id) => api.delete(`/admin/users/${id}`),
  verifyUser: (id, body) => api.put(`/admin/users/${id}/verify`, body),
  getDomains: () => api.get("/domains"),
  getQuestion: (id) => api.get(`/questions/${id}`),
  createDomain: (body) => api.post("/admin/domains", body),
  updateDomain: (id, body) => api.put(`/admin/domains/${id}`, body),
  deleteDomain: (id) => api.delete(`/admin/domains/${id}`),
  getQuestions: (params) => api.get("/questions", { params }),
  createQuestion: (body) => api.post("/admin/questions", body),
  updateQuestion: (id, body) => api.put(`/admin/questions/${id}`, body),
  deleteQuestion: (id) => api.delete(`/admin/questions/${id}`),
  getInterviews: (params) => api.get("/admin/interviews", { params }),
  getInterview: (id) => api.get(`/admin/interviews/${id}`),
  createInterview: (body) => api.post("/admin/interviews", body),
  updateInterview: (id, body) => api.put(`/admin/interviews/${id}`, body),
  deleteInterview: (id) => api.delete(`/admin/interviews/${id}`),
  getInterviewSubmissions: (id) => api.get(`/admin/interviews/${id}/submissions`),
  assignQuestions: (body) => api.post("/admin/assign_questions", body),
  getResults: (params) => api.get("/admin/results", { params }),
  deleteResult: (id) => api.delete(`/admin/results/${id}`),
  getCheatingLogs: (params) => api.get("/admin/cheating/logs", { params }),
  getCheatingReport: (interviewId) => api.get(`/admin/cheating/${interviewId}`),

  // Backward-compatible aliases
  dashboardData: () => api.get("/admin/dashboard").then(withData),
  domains: () => api.get("/domains").then(withData),
  listQuestions: (domainId) =>
    api.get("/questions", { params: domainId ? { domain_id: domainId } : {} }).then(withData),
  interviews: (params) => api.get("/admin/interviews", { params }).then(withData),
  results: (params) => api.get("/admin/results", { params }).then(withData),
  interviewSubmissions: (interviewId) =>
    api.get(`/admin/interviews/${interviewId}/submissions`).then(withData),
  cheatingLogs: (params) => api.get("/admin/cheating/logs", { params }).then(withData),
};

export const candidateApi = {
  dashboard: () => api.get("/candidate/dashboard").then(withData),
  getProfile: () => api.get("/candidate/profile").then(withData),
  updateProfile: (body) => api.put("/candidate/profile", body).then(withData),
  results: () => api.get("/candidate/results").then(withData),
  interviews: (params) => api.get("/interviews", { params }).then(withData),
  getUpcomingInterviews: () =>
    api.get("/interviews", { params: { status: "scheduled" } }).then(withData),
  registerInterview: (body) =>
    api.post("/interviews/register", typeof body === "object" ? body : { interview_id: body }).then(withData),
  startInterview: (body) =>
    api.post("/interviews/start", typeof body === "object" ? body : { interview_id: body }).then(withData),
  sessionByInterview: (interviewId) => api.get(`/interviews/session/${interviewId}`).then(withData),
  getSession: (interviewId) => api.get(`/interviews/session/${interviewId}`).then(withData),
  sessionStatus: (sessionId) => api.get(`/interviews/sessions/${sessionId}/status`).then(withData),
  saveAnswer: (sessionId, questionId, payload) =>
    api.post(`/answers/session/${sessionId}/question/${questionId}`, payload).then(withData),
  updateAnswer: (sessionId, questionId, payload) =>
    api.put(`/answers/session/${sessionId}/question/${questionId}`, payload).then(withData),
  saveSpeechAnalysis: (sessionId, questionId, body) =>
    api.post(`/speech-analysis/session/${sessionId}/question/${questionId}`, body).then(withData),
  getSpeechSummary: (sessionId) => api.get(`/speech-analysis/session/${sessionId}`).then(withData),
  completeInterview: (interviewId) => api.post(`/interviews/${interviewId}/complete`).then(withData),
  candidateSubmissions: getCandidateSubmissionsByInterview,
  getSubmissions: getCandidateSubmissionsByInterview,
  interviewDetails: (interviewId) => api.get(`/interviews/${interviewId}/questions`).then(withData),
  logCheating: (payload) => api.post("/cheating/log", payload).then(withData),
  speechToText: (formData) =>
    api
      .post("/speech-to-text", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then(withData),
  // Additional aliases for newer pages
  getInterviews: (params) => api.get("/interviews", { params }).then(withData),
  getResults: () => api.get("/candidate/results").then(withData),
};

export default api;
