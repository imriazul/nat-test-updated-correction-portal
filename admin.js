/**
 * Examinee Information Correction Portal — Admin Console Logic
 * ---------------------------------------------------------------------------
 * Handles admin authentication, live syncing with examinee submissions,
 * Approve / Reject workflow with required rejection notes, modern HTML
 * decision email generation, CSV export, and portal settings.
 */

(function () {
  "use strict";

  const ADMIN_SESSION_KEY = ADMIN_CONFIG.sessionStorageKey;
  const ADMIN_RECORDS_KEY = ADMIN_CONFIG.adminRecordsStorageKey;
  const EMAIL_LOGS_KEY = ADMIN_CONFIG.adminEmailLogStorageKey;
  const PORTAL_OVERRIDE_KEY = ADMIN_CONFIG.portalOverrideStorageKey;

  // -------------------------------------------------------------------------
  // 1. Admin Auth Guard
  // -------------------------------------------------------------------------
  function getAdminSession() {
    try {
      const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (!raw) {
        window.location.replace("admin-login.html");
        return null;
      }
      const sess = JSON.parse(raw);
      if (!sess || !sess.token || !sess.admin || Number(sess.expiresAt) <= Date.now()) {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
        window.location.replace("admin-login.html");
        return null;
      }
      return sess;
    } catch (err) {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      window.location.replace("admin-login.html");
      return null;
    }
  }

  const adminSession = getAdminSession();
  if (!adminSession) return;

  // -------------------------------------------------------------------------
  // 2. DOM References
  // -------------------------------------------------------------------------
  const el = {
    adminNavName: document.getElementById("admin-nav-name"),
    adminNavRole: document.getElementById("admin-nav-role"),
    adminLogoutBtn: document.getElementById("admin-logout-btn"),
    navPortalDot: document.getElementById("nav-portal-dot"),
    navPortalLabel: document.getElementById("nav-portal-label"),

    toast: document.getElementById("admin-toast"),
    toastIcon: document.getElementById("admin-toast-icon"),
    toastText: document.getElementById("admin-toast-text"),

    kpiTotal: document.getElementById("kpi-total"),
    kpiPending: document.getElementById("kpi-pending"),
    kpiApproved: document.getElementById("kpi-approved"),
    kpiRejected: document.getElementById("kpi-rejected"),

    searchInput: document.getElementById("admin-search"),
    filterStatus: document.getElementById("filter-status"),
    filterType: document.getElementById("filter-type"),
    tbody: document.getElementById("requests-tbody"),
    emptyState: document.getElementById("table-empty-state"),

    btnExportCsv: document.getElementById("btn-export-csv"),
    btnOpenEmailLogs: document.getElementById("btn-open-email-logs"),
    emailLogCount: document.getElementById("email-log-count"),

    // Review Modal
    modalReview: document.getElementById("modal-review"),
    reviewRefId: document.getElementById("review-ref-id"),
    reviewModalBody: document.getElementById("review-modal-body"),
    decisionNote: document.getElementById("decision-note"),
    decisionNoteError: document.getElementById("decision-note-error"),
    closeReviewModal: document.getElementById("close-review-modal"),
    btnCancelReview: document.getElementById("btn-cancel-review"),
    btnApproveRequest: document.getElementById("btn-approve-request"),
    btnRejectRequest: document.getElementById("btn-reject-request"),

    // Decision Email Modal
    modalDecisionEmail: document.getElementById("modal-decision-email"),
    decisionEmailMeta: document.getElementById("decision-email-meta"),
    decisionEmailRender: document.getElementById("decision-email-render"),
    btnCopyEmailHtml: document.getElementById("btn-copy-email-html"),
    closeDecisionEmail: document.getElementById("close-decision-email"),

    // Portal Settings Modal
    btnOpenPortalSettings: document.getElementById("btn-open-portal-settings"),
    modalPortalSettings: document.getElementById("modal-portal-settings"),
    closePortalSettings: document.getElementById("close-portal-settings"),
    cancelPortalSettings: document.getElementById("cancel-portal-settings"),
    savePortalSettings: document.getElementById("save-portal-settings"),
    togglePortalActiveBtn: document.getElementById("toggle-portal-active-btn"),
    adminDeadlineInput: document.getElementById("admin-deadline-input"),

    // Email Logs Modal
    modalEmailLogs: document.getElementById("modal-email-logs"),
    closeEmailLogs: document.getElementById("close-email-logs"),
    emailLogsList: document.getElementById("email-logs-list")
  };

  // -------------------------------------------------------------------------
  // 3. Utilities
  // -------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return "—";
    const parts = String(isoDate).split("-");
    if (parts.length !== 3) return isoDate;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }

  function showToast(msg, tone = "emerald") {
    el.toastText.textContent = msg;
    el.toastIcon.className = `w-2.5 h-2.5 rounded-full shrink-0 ${
      tone === "rose" ? "bg-rose-400" : tone === "amber" ? "bg-amber-400" : "bg-emerald-400"
    }`;
    el.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.toast.classList.add("hidden"), 3200);
  }

  // -------------------------------------------------------------------------
  // 4. Data Store (Seeded + Live Examinee Submissions)
  // -------------------------------------------------------------------------
  let records = [];
  let emailLogs = [];
  let activeReviewRefId = null;
  let lastRenderedEmailHtml = "";

  function loadRecords() {
    let stored = [];
    try {
      const raw = localStorage.getItem(ADMIN_RECORDS_KEY);
      if (raw) {
        stored = JSON.parse(raw);
      } else {
        stored = DUMMY_ADMIN_SUBMISSIONS.map((r) => ({ ...r }));
        localStorage.setItem(ADMIN_RECORDS_KEY, JSON.stringify(stored));
      }
    } catch (e) {
      stored = DUMMY_ADMIN_SUBMISSIONS.map((r) => ({ ...r }));
    }

    // Merge any live examinee submissions from localStorage (examinee_correction_submitted_*)
    const byRef = new Map(stored.map((item) => [item.referenceId, item]));
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("examinee_correction_submitted_")) {
        try {
          const sub = JSON.parse(localStorage.getItem(key));
          if (sub && sub.referenceId && !byRef.has(sub.referenceId)) {
            const matchedExaminee = DUMMY_EXAMINEES.find((e) => e.examineeId === sub.examineeId);
            byRef.set(sub.referenceId, {
              ...sub,
              examineeName: matchedExaminee ? matchedExaminee.name : sub.examineeId,
              phone: matchedExaminee ? matchedExaminee.phone : "—",
              photoUrl: matchedExaminee ? matchedExaminee.photoUrl : "",
              adminNote: sub.adminNote || "",
              reviewedAt: sub.reviewedAt || null,
              reviewedBy: sub.reviewedBy || null
            });
          }
        } catch (err) {
          // Ignore malformed entry
        }
      }
    }

    records = Array.from(byRef.values()).sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );
    localStorage.setItem(ADMIN_RECORDS_KEY, JSON.stringify(records));
  }

  function saveRecords() {
    localStorage.setItem(ADMIN_RECORDS_KEY, JSON.stringify(records));
  }

  function syncExamineeSubmissionRecord(record) {
    const examineeKey = `examinee_correction_submitted_${record.examineeId}`;
    try {
      const raw = localStorage.getItem(examineeKey);
      if (raw) {
        const sub = JSON.parse(raw);
        sub.status = record.status;
        sub.adminNote = record.adminNote;
        sub.reviewedAt = record.reviewedAt;
        sub.reviewedBy = record.reviewedBy;
        localStorage.setItem(examineeKey, JSON.stringify(sub));
      }
    } catch (err) {
      // Ignore
    }
  }

  function loadEmailLogs() {
    try {
      const raw = localStorage.getItem(EMAIL_LOGS_KEY);
      emailLogs = raw ? JSON.parse(raw) : [];
    } catch (e) {
      emailLogs = [];
    }
    el.emailLogCount.textContent = String(emailLogs.length);
  }

  function saveEmailLogs() {
    localStorage.setItem(EMAIL_LOGS_KEY, JSON.stringify(emailLogs));
    el.emailLogCount.textContent = String(emailLogs.length);
  }

  // -------------------------------------------------------------------------
  // 5. Filtering, KPIs & Table Rendering
  // -------------------------------------------------------------------------
  function getFilteredRecords() {
    const q = el.searchInput.value.trim().toLowerCase();
    const statusVal = el.filterStatus.value;
    const typeVal = el.filterType.value;

    return records.filter((rec) => {
      if (statusVal !== "all" && rec.status !== statusVal) return false;
      if (typeVal !== "all" && !(rec.correctionTypes || []).includes(typeVal)) return false;
      if (q) {
        const hay = `${rec.referenceId} ${rec.examineeId} ${rec.examineeName || ""} ${rec.email || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderKPIs() {
    el.kpiTotal.textContent = String(records.length);
    el.kpiPending.textContent = String(records.filter((r) => r.status === "Pending Review").length);
    el.kpiApproved.textContent = String(records.filter((r) => r.status === "Approved").length);
    el.kpiRejected.textContent = String(records.filter((r) => r.status === "Rejected").length);
  }

  function statusBadgeHtml(status) {
    if (status === "Approved") {
      return '<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Approved</span>';
    }
    if (status === "Rejected") {
      return '<span class="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-semibold text-rose-700"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Rejected</span>';
    }
    return '<span class="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Pending Review</span>';
  }

  function typeBadgesHtml(types) {
    const map = { name: "Name", dob: "DOB", photo: "Photo" };
    return (types || [])
      .map(
        (t) =>
          `<span class="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">${map[t] || t}</span>`
      )
      .join(" ");
  }

  function renderTable() {
    renderKPIs();
    const rows = getFilteredRecords();
    el.tbody.innerHTML = "";

    if (rows.length === 0) {
      el.emptyState.classList.remove("hidden");
      return;
    }
    el.emptyState.classList.add("hidden");

    rows.forEach((rec) => {
      const tr = document.createElement("tr");
      tr.className = "hover:bg-slate-50/80 transition";
      tr.innerHTML = `
        <td class="px-5 py-4 whitespace-nowrap">
          <div class="font-mono text-xs font-bold text-indigo-700">${escapeHtml(rec.examineeId)}</div>
          <div class="text-[11px] text-slate-400 mt-0.5">${new Date(rec.submittedAt).toLocaleString()}</div>
        </td>
        <td class="px-5 py-4">
          <div class="flex items-center gap-3">
            ${
              rec.photoUrl
                ? `<img src="${rec.photoUrl}" alt="" class="w-8 h-8 rounded-full object-cover bg-slate-200 shrink-0" />`
                : `<div class="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold shrink-0">${escapeHtml((rec.examineeName || "EX").slice(0, 2))}</div>`
            }
            <div class="min-w-0">
              <div class="font-semibold text-slate-900 truncate max-w-[200px]">${escapeHtml(rec.examineeName || "Examinee")}</div>
              <div class="text-xs text-slate-500 truncate max-w-[200px]">${escapeHtml(rec.email || "—")}</div>
              <div class="text-[11px] font-mono text-slate-400 mt-0.5">${escapeHtml(rec.phone || "—")}</div>
            </div>
          </div>
        </td>
        <td class="px-5 py-4 whitespace-nowrap">
          <div class="flex flex-wrap gap-1">${typeBadgesHtml(rec.correctionTypes)}</div>
        </td>
        <td class="px-5 py-4 whitespace-nowrap">
          <div class="text-xs font-semibold text-slate-800">${escapeHtml(rec.supportingDocumentType)}</div>
          <div class="text-[11px] text-slate-400 truncate max-w-[150px]">${escapeHtml(rec.supportingDocumentFile)}</div>
        </td>
        <td class="px-5 py-4 whitespace-nowrap">${statusBadgeHtml(rec.status)}</td>
        <td class="px-5 py-4 whitespace-nowrap text-right">
          <button
            type="button"
            data-review-id="${escapeHtml(rec.referenceId)}"
            class="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition"
          >
            <span>${rec.status === "Pending Review" ? "Review" : "View"}</span>
          </button>
        </td>
      `;
      el.tbody.appendChild(tr);
    });

    el.tbody.querySelectorAll("[data-review-id]").forEach((btn) => {
      btn.addEventListener("click", () => openReviewModal(btn.getAttribute("data-review-id")));
    });
  }

  // -------------------------------------------------------------------------
  // 6. Review Modal & Approve / Reject Workflow
  // -------------------------------------------------------------------------
  function openReviewModal(refId) {
    const rec = records.find((r) => r.referenceId === refId);
    if (!rec) return;
    activeReviewRefId = refId;

    el.reviewRefId.textContent = `${rec.referenceId} • Submitted ${new Date(rec.submittedAt).toLocaleString()}`;
    el.decisionNote.value = rec.adminNote || "";
    el.decisionNoteError.classList.add("hidden");
    el.decisionNote.classList.remove("border-rose-400");

    const changeCards = [];
    if (rec.changes && rec.changes.name) {
      changeCards.push(`
        <div class="rounded-xl border border-slate-200 p-4 space-y-2">
          <p class="text-xs font-bold uppercase tracking-wider text-indigo-600">Full Name Correction</p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div class="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
              <span class="text-slate-400 uppercase block text-[10px]">Current</span>
              <span class="font-medium text-slate-600 line-through">${escapeHtml(rec.changes.name.current)}</span>
            </div>
            <div class="rounded-lg bg-emerald-50/70 p-2.5 border border-emerald-200">
              <span class="text-emerald-600 uppercase block text-[10px]">Requested</span>
              <span class="font-bold text-slate-900">${escapeHtml(rec.changes.name.requested)}</span>
            </div>
          </div>
        </div>
      `);
    }
    if (rec.changes && rec.changes.dob) {
      changeCards.push(`
        <div class="rounded-xl border border-slate-200 p-4 space-y-2">
          <p class="text-xs font-bold uppercase tracking-wider text-indigo-600">Date of Birth Correction</p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div class="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
              <span class="text-slate-400 uppercase block text-[10px]">Current</span>
              <span class="font-medium text-slate-600 line-through">${escapeHtml(formatDateDisplay(rec.changes.dob.current))}</span>
            </div>
            <div class="rounded-lg bg-emerald-50/70 p-2.5 border border-emerald-200">
              <span class="text-emerald-600 uppercase block text-[10px]">Requested</span>
              <span class="font-bold text-slate-900">${escapeHtml(formatDateDisplay(rec.changes.dob.requested))}</span>
            </div>
          </div>
        </div>
      `);
    }
    if (rec.changes && rec.changes.photo) {
      changeCards.push(`
        <div class="rounded-xl border border-slate-200 p-4 space-y-2">
          <p class="text-xs font-bold uppercase tracking-wider text-indigo-600">Examinee Photo Correction</p>
          <div class="grid grid-cols-2 gap-3 text-xs">
            <div class="rounded-lg bg-slate-50 p-3 border border-slate-200/70 flex flex-col items-center">
              <span class="text-slate-400 uppercase text-[10px] mb-2">Current</span>
              <img src="${rec.changes.photo.currentUrl || rec.photoUrl}" alt="Current" class="w-16 h-16 rounded-full object-cover ring-2 ring-slate-200" />
            </div>
            <div class="rounded-lg bg-emerald-50/70 p-3 border border-emerald-200 flex flex-col items-center">
              <span class="text-emerald-600 uppercase text-[10px] mb-2">New Photo</span>
              ${
                rec.changes.photo.newPhotoUrl
                  ? `<img src="${rec.changes.photo.newPhotoUrl}" alt="New" class="w-16 h-20 rounded-lg object-cover ring-2 ring-emerald-400" />`
                  : `<span class="font-semibold text-slate-700 text-center mt-2">${escapeHtml(rec.changes.photo.newFileName)}</span>`
              }
            </div>
          </div>
        </div>
      `);
    }

    el.reviewModalBody.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
        <div class="flex items-center gap-3">
          ${
            rec.photoUrl
              ? `<img src="${rec.photoUrl}" alt="" class="w-11 h-11 rounded-full object-cover bg-slate-200" />`
              : ""
          }
          <div>
            <p class="font-bold text-slate-900">${escapeHtml(rec.examineeName || "Examinee")}</p>
            <p class="text-xs text-slate-500 font-mono">ID: ${escapeHtml(rec.examineeId)} &bull; ${escapeHtml(rec.phone || "—")}</p>
            <p class="text-xs text-slate-500">${escapeHtml(rec.email || "—")}</p>
          </div>
        </div>
        <div>${statusBadgeHtml(rec.status)}</div>
      </div>

      <div class="space-y-3">${changeCards.join("")}</div>

      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between text-xs">
        <div>
          <span class="text-slate-400 uppercase font-semibold">Supporting Document:</span>
          <span class="font-bold text-slate-800 ml-1">${escapeHtml(rec.supportingDocumentType)}</span>
        </div>
        <span class="font-mono text-slate-600">${escapeHtml(rec.supportingDocumentFile)}</span>
      </div>
    `;

    el.modalReview.classList.remove("hidden");
  }

  function closeReviewModal() {
    el.modalReview.classList.add("hidden");
    activeReviewRefId = null;
  }

  // -------------------------------------------------------------------------
  // 7. Modern Design Decision Email Builder & Sender
  // -------------------------------------------------------------------------
  function buildDecisionEmailHtml(rec) {
    const isApproved = rec.status === "Approved";
    const headerBg = isApproved
      ? "linear-gradient(135deg, #059669 0%, #0d9488 100%)"
      : "linear-gradient(135deg, #e11d48 0%, #be123c 100%)";
    const badgeBg = isApproved ? "#ecfdf5" : "#fff1f2";
    const badgeText = isApproved ? "#047857" : "#be123c";
    const badgeBorder = isApproved ? "#a7f3d0" : "#fecdd3";

    const changeRows = [];
    if (rec.changes && rec.changes.name) {
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Full Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;text-decoration:line-through;">${escapeHtml(rec.changes.name.current)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(rec.changes.name.requested)}</td>
        </tr>
      `);
    }
    if (rec.changes && rec.changes.dob) {
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Date of Birth</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;text-decoration:line-through;">${escapeHtml(formatDateDisplay(rec.changes.dob.current))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(formatDateDisplay(rec.changes.dob.requested))}</td>
        </tr>
      `);
    }
    if (rec.changes && rec.changes.photo) {
      const oldFile = rec.changes.photo.currentFileName || `${rec.examineeId}_old_photo.jpg`;
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Examinee Photo</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;font-family:monospace;text-decoration:line-through;">${escapeHtml(oldFile)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-family:monospace;font-weight:600;">${escapeHtml(rec.changes.photo.newFileName)}</td>
        </tr>
      `);
    }

    const noteBlock = rec.adminNote
      ? `
        <div style="margin-top:20px;padding:14px 16px;border-radius:12px;background:${isApproved ? "#f8fafc" : "#fff1f2"};border:1px solid ${isApproved ? "#e2e8f0" : "#fecdd3"};">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:${isApproved ? "#475569" : "#be123c"};">
            ${isApproved ? "Reviewer Note" : "Reason for Rejection"}
          </p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#1e293b;">${escapeHtml(rec.adminNote)}</p>
        </div>
      `
      : "";

    return `
      <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 25px -5px rgba(15,23,42,0.08);">
        <div style="background:${headerBg};padding:28px 28px 24px;color:#ffffff;">
          <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;opacity:0.9;">Examinee Information Correction Portal</p>
          <h1 style="margin:0;font-size:22px;font-weight:800;line-height:1.25;">
            Correction Request ${isApproved ? "Approved" : "Rejected"}
          </h1>
        </div>

        <div style="padding:28px;">
          <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:${badgeBg};color:${badgeText};border:1px solid ${badgeBorder};font-size:12px;font-weight:700;margin-bottom:18px;">
            STATUS: ${rec.status.toUpperCase()}
          </div>

          <p style="margin:0 0 12px 0;font-size:14px;color:#334155;line-height:1.6;">
            Dear <strong style="color:#0f172a;">${escapeHtml(rec.examineeName || "Examinee")}</strong>,
          </p>
          <p style="margin:0 0 18px 0;font-size:14px;color:#475569;line-height:1.6;">
            ${
              isApproved
                ? `Your examinee information correction application for Examinee Number <strong style="font-family:monospace;color:#0f172a;">${escapeHtml(rec.examineeId)}</strong> has been <strong>approved</strong>. Your official examinee record has been updated.`
                : `We regret to inform you that your examinee information correction application for Examinee Number <strong style="font-family:monospace;color:#0f172a;">${escapeHtml(rec.examineeId)}</strong> has been <strong>rejected</strong> after verification.`
            }
          </p>

          <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
            <thead>
              <tr style="background:#f8fafc;">
                <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;border-bottom:1px solid #e2e8f0;">Field</th>
                <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;border-bottom:1px solid #e2e8f0;">Previous</th>
                <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;border-bottom:1px solid #e2e8f0;">Requested</th>
              </tr>
            </thead>
            <tbody>${changeRows.join("")}</tbody>
          </table>

          ${noteBlock}

          <div style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
            <p style="margin:0;">Examinee ID: <strong style="font-family:monospace;color:#334155;">${escapeHtml(rec.examineeId)}</strong> &bull; Reviewed on ${new Date(rec.reviewedAt).toLocaleString()}</p>
          </div>
        </div>

        <div style="background:#f8fafc;padding:16px 28px;text-align:center;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;">
          This is an automated notification from the Examination Authority &bull; Do not reply to this email.
        </div>
      </div>
    `;
  }

  function processDecision(newStatus) {
    const rec = records.find((r) => r.referenceId === activeReviewRefId);
    if (!rec) return;

    const note = el.decisionNote.value.trim();
    if (newStatus === "Rejected" && !note) {
      el.decisionNoteError.classList.remove("hidden");
      el.decisionNote.classList.add("border-rose-400");
      el.decisionNote.focus();
      return;
    }

    rec.status = newStatus;
    rec.adminNote = note;
    rec.reviewedAt = new Date().toISOString();
    rec.reviewedBy = adminSession.admin.name;

    saveRecords();
    syncExamineeSubmissionRecord(rec);
    renderTable();

    const emailSubject = `[${rec.examineeId}] Correction Application ${newStatus}`;
    const emailHtml = buildDecisionEmailHtml(rec);

    const logEntry = {
      id: "eml_" + Date.now(),
      referenceId: rec.referenceId,
      to: rec.email,
      subject: emailSubject,
      status: newStatus,
      sentAt: rec.reviewedAt,
      html: emailHtml
    };

    // TODO: Replace with fetch('/api/admin/send-decision-email.php', { method: 'POST', body: JSON.stringify(logEntry) })
    console.log("[Admin Panel] Decision & Modern Email Triggered:", logEntry);

    emailLogs.unshift(logEntry);
    saveEmailLogs();

    closeReviewModal();
    openDecisionEmailModal(logEntry);
    showToast(
      `Request ${rec.referenceId} ${newStatus.toLowerCase()} & email sent to ${rec.email}`,
      newStatus === "Approved" ? "emerald" : "rose"
    );
  }

  function openDecisionEmailModal(logEntry) {
    lastRenderedEmailHtml = logEntry.html;
    el.decisionEmailMeta.textContent = `To: ${logEntry.to} • Subject: ${logEntry.subject}`;
    el.decisionEmailRender.innerHTML = logEntry.html;
    el.modalDecisionEmail.classList.remove("hidden");
  }

  // -------------------------------------------------------------------------
  // 8. Export CSV
  // -------------------------------------------------------------------------
  function csvCell(val) {
    const str = String(val == null ? "" : val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportFilteredCsv() {
    const rows = getFilteredRecords();
    if (rows.length === 0) {
      showToast("No records to export.", "amber");
      return;
    }

    const headers = [
      "Reference ID",
      "Examinee ID",
      "Examinee Name",
      "Email",
      "Correction Types",
      "Name (Current -> Requested)",
      "DOB (Current -> Requested)",
      "Supporting Document Type",
      "Supporting Document File",
      "Status",
      "Admin Note",
      "Submitted At",
      "Reviewed At",
      "Reviewed By"
    ];

    const lines = [headers.map(csvCell).join(",")];
    rows.forEach((r) => {
      const nameChange = r.changes && r.changes.name ? `${r.changes.name.current} -> ${r.changes.name.requested}` : "";
      const dobChange = r.changes && r.changes.dob ? `${r.changes.dob.current} -> ${r.changes.dob.requested}` : "";
      lines.push(
        [
          r.referenceId,
          r.examineeId,
          r.examineeName || "",
          r.email,
          (r.correctionTypes || []).join("; "),
          nameChange,
          dobChange,
          r.supportingDocumentType,
          r.supportingDocumentFile,
          r.status,
          r.adminNote || "",
          r.submittedAt,
          r.reviewedAt || "",
          r.reviewedBy || ""
        ]
          .map(csvCell)
          .join(",")
      );
    });

    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `correction-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${rows.length} correction request(s) to CSV.`);
  }

  // -------------------------------------------------------------------------
  // 9. Portal Settings (Active Toggle & Deadline Override)
  // -------------------------------------------------------------------------
  let tempPortalActive = PORTAL_CONFIG.isPortalActive;
  let tempDeadlineISO = PORTAL_CONFIG.deadlineISO;

  function loadPortalOverride() {
    try {
      const raw = localStorage.getItem(PORTAL_OVERRIDE_KEY);
      if (raw) {
        const ov = JSON.parse(raw);
        if (typeof ov.isPortalActive === "boolean") tempPortalActive = ov.isPortalActive;
        if (ov.deadlineISO) tempDeadlineISO = ov.deadlineISO;
      }
    } catch (e) {
      // Ignore
    }
    syncNavPortalPill();
  }

  function syncNavPortalPill() {
    el.navPortalDot.className = `w-2 h-2 rounded-full ${tempPortalActive ? "bg-emerald-400" : "bg-rose-400"}`;
    el.navPortalLabel.textContent = tempPortalActive ? "Portal: Active" : "Portal: Closed";
    el.togglePortalActiveBtn.textContent = tempPortalActive ? "ACTIVE" : "DISABLED";
    el.togglePortalActiveBtn.className = tempPortalActive
      ? "rounded-xl px-4 py-2 text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 transition"
      : "rounded-xl px-4 py-2 text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 transition";
  }

  function toDatetimeLocalValue(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // -------------------------------------------------------------------------
  // 10. Event Bindings & Init
  // -------------------------------------------------------------------------
  el.adminNavName.textContent = adminSession.admin.name;
  el.adminNavRole.textContent = adminSession.admin.role;

  el.adminLogoutBtn.addEventListener("click", () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    window.location.replace("admin-login.html");
  });

  el.searchInput.addEventListener("input", renderTable);
  el.filterStatus.addEventListener("change", renderTable);
  el.filterType.addEventListener("change", renderTable);

  document.querySelectorAll("[data-kpi-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      el.filterStatus.value = btn.getAttribute("data-kpi-filter");
      renderTable();
    });
  });

  el.btnExportCsv.addEventListener("click", exportFilteredCsv);

  el.closeReviewModal.addEventListener("click", closeReviewModal);
  el.btnCancelReview.addEventListener("click", closeReviewModal);
  el.btnApproveRequest.addEventListener("click", () => processDecision("Approved"));
  el.btnRejectRequest.addEventListener("click", () => processDecision("Rejected"));
  el.decisionNote.addEventListener("input", () => {
    el.decisionNoteError.classList.add("hidden");
    el.decisionNote.classList.remove("border-rose-400");
  });

  el.closeDecisionEmail.addEventListener("click", () => el.modalDecisionEmail.classList.add("hidden"));
  el.btnCopyEmailHtml.addEventListener("click", () => {
    if (!lastRenderedEmailHtml) return;
    navigator.clipboard.writeText(lastRenderedEmailHtml).then(() => {
      showToast("Email HTML copied to clipboard.");
    });
  });

  el.btnOpenEmailLogs.addEventListener("click", () => {
    if (emailLogs.length === 0) {
      el.emailLogsList.innerHTML = '<p class="py-8 text-center text-xs text-slate-500">No decision emails sent yet.</p>';
    } else {
      el.emailLogsList.innerHTML = emailLogs
        .map(
          (log, idx) => `
          <div class="py-3 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="font-semibold text-slate-900 truncate">${escapeHtml(log.subject)}</p>
              <p class="text-xs text-slate-500 mt-0.5">To: ${escapeHtml(log.to)} &bull; ${new Date(log.sentAt).toLocaleString()}</p>
            </div>
            <button type="button" data-email-idx="${idx}" class="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition">
              View Email
            </button>
          </div>
        `
        )
        .join("");
      el.emailLogsList.querySelectorAll("[data-email-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const log = emailLogs[Number(btn.getAttribute("data-email-idx"))];
          if (log) openDecisionEmailModal(log);
        });
      });
    }
    el.modalEmailLogs.classList.remove("hidden");
  });
  el.closeEmailLogs.addEventListener("click", () => el.modalEmailLogs.classList.add("hidden"));

  el.btnOpenPortalSettings.addEventListener("click", () => {
    el.adminDeadlineInput.value = toDatetimeLocalValue(tempDeadlineISO);
    syncNavPortalPill();
    el.modalPortalSettings.classList.remove("hidden");
  });
  el.closePortalSettings.addEventListener("click", () => el.modalPortalSettings.classList.add("hidden"));
  el.cancelPortalSettings.addEventListener("click", () => el.modalPortalSettings.classList.add("hidden"));

  el.togglePortalActiveBtn.addEventListener("click", () => {
    tempPortalActive = !tempPortalActive;
    syncNavPortalPill();
  });

  el.savePortalSettings.addEventListener("click", () => {
    if (el.adminDeadlineInput.value) {
      tempDeadlineISO = new Date(el.adminDeadlineInput.value).toISOString();
    }
    localStorage.setItem(
      PORTAL_OVERRIDE_KEY,
      JSON.stringify({ isPortalActive: tempPortalActive, deadlineISO: tempDeadlineISO })
    );
    syncNavPortalPill();
    el.modalPortalSettings.classList.add("hidden");
    showToast("Portal settings saved.");
  });

  loadPortalOverride();
  loadRecords();
  loadEmailLogs();
  renderTable();
})();
