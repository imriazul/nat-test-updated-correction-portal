/**
 * Examinee Information Correction Portal — Main Application Logic
 * ---------------------------------------------------------------------------
 * Handles sessionStorage authentication, deadline countdown, blocking modals,
 * 4-step correction wizard, conditional document rules, strict 5 MB file
 * validation, mock submission, and dev testing controls.
 */

(function () {
  "use strict";

  const SESSION_KEY = PORTAL_CONFIG.sessionStorageKey;
  const REDIRECT_KEY = PORTAL_CONFIG.redirectStorageKey;
  const MAX_BYTES = PORTAL_CONFIG.maxFileSizeMB * 1024 * 1024;

  // -------------------------------------------------------------------------
  // 1. Authentication & sessionStorage Guard
  // -------------------------------------------------------------------------
  function redirectToLogin(reason) {
    sessionStorage.setItem(REDIRECT_KEY, "index.html");
    const suffix = reason ? `?reason=${encodeURIComponent(reason)}` : "";
    window.location.replace(`login.html${suffix}`);
  }

  function getValidSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) {
        redirectToLogin("unauthenticated");
        return null;
      }
      const session = JSON.parse(raw);
      if (!session || !session.token || !session.examinee) {
        sessionStorage.removeItem(SESSION_KEY);
        redirectToLogin("unauthenticated");
        return null;
      }
      if (Number(session.expiresAt) <= Date.now()) {
        sessionStorage.removeItem(SESSION_KEY);
        redirectToLogin("expired");
        return null;
      }
      return session;
    } catch (err) {
      sessionStorage.removeItem(SESSION_KEY);
      redirectToLogin("unauthenticated");
      return null;
    }
  }

  const activeSession = getValidSession();
  if (!activeSession) {
    return; // Redirecting to login.html
  }

  const examinee = activeSession.examinee;

  // -------------------------------------------------------------------------
  // 2. Application State
  // -------------------------------------------------------------------------
  const portalState = (() => {
    let isPortalActive = PORTAL_CONFIG.isPortalActive;
    let deadlineMs = new Date(PORTAL_CONFIG.deadlineISO).getTime();
    try {
      const ovRaw = typeof ADMIN_CONFIG !== "undefined" && localStorage.getItem(ADMIN_CONFIG.portalOverrideStorageKey);
      if (ovRaw) {
        const ov = JSON.parse(ovRaw);
        if (typeof ov.isPortalActive === "boolean") isPortalActive = ov.isPortalActive;
        if (ov.deadlineISO) {
          const parsed = new Date(ov.deadlineISO).getTime();
          if (!Number.isNaN(parsed)) deadlineMs = parsed;
        }
      }
    } catch (e) {
      // Ignore malformed override
    }
    return {
      isPortalActive,
      deadlineMs,
      originalDeadlineMs: deadlineMs,
      isDeadlineSimulatedExpired: false
    };
  })();

  const wizardState = {
    currentStep: 1,
    highestVisitedStep: 1,
    selectedTypes: {
      name: false,
      dob: false,
      photo: false
    },
    newName: "",
    newDobISO: "",
    docType: "",
    supportFile: null,
    supportPreviewUrl: null,
    faceFile: null,
    facePreviewUrl: null,
    lastSubmission: null
  };

  // -------------------------------------------------------------------------
  // 3. DOM References
  // -------------------------------------------------------------------------
  const el = {
    portalShell: document.getElementById("portal-shell"),
    navAvatar: document.getElementById("nav-avatar"),
    navName: document.getElementById("nav-name"),
    navId: document.getElementById("nav-id"),
    logoutBtn: document.getElementById("logout-btn"),

    deadlineFormatted: document.getElementById("deadline-formatted"),
    cdDays: document.getElementById("cd-days"),
    cdHours: document.getElementById("cd-hours"),
    cdMinutes: document.getElementById("cd-minutes"),
    cdSeconds: document.getElementById("cd-seconds"),

    modalDisabled: document.getElementById("modal-portal-disabled"),
    modalExpired: document.getElementById("modal-deadline-expired"),

    stepperHeader: document.getElementById("stepper-header"),
    stepperList: document.getElementById("stepper-list"),
    stepPanels: {
      1: document.getElementById("step-1"),
      2: document.getElementById("step-2"),
      3: document.getElementById("step-3"),
      4: document.getElementById("step-4"),
      success: document.getElementById("step-success")
    },

    // Step 1
    profilePhoto: document.getElementById("profile-photo"),
    profileName: document.getElementById("profile-name"),
    profileId: document.getElementById("profile-id"),
    profileDob: document.getElementById("profile-dob"),
    profileEmail: document.getElementById("profile-email"),
    profilePhone: document.getElementById("profile-phone"),
    btnStep1Next: document.getElementById("btn-step1-next"),

    // Step 2
    step2Error: document.getElementById("step2-error"),
    step2ErrorText: document.getElementById("step2-error-text"),
    step2CurrentName: document.getElementById("step2-current-name"),
    step2CurrentDob: document.getElementById("step2-current-dob"),
    chkName: document.getElementById("chk-name"),
    chkDob: document.getElementById("chk-dob"),
    chkPhoto: document.getElementById("chk-photo"),
    cardTypeName: document.getElementById("card-type-name"),
    cardTypeDob: document.getElementById("card-type-dob"),
    cardTypePhoto: document.getElementById("card-type-photo"),
    fieldNewNameWrap: document.getElementById("field-new-name-wrap"),
    fieldNewDobWrap: document.getElementById("field-new-dob-wrap"),
    fieldNameDobNote: document.getElementById("field-name-dob-note"),
    fieldPhotoNote: document.getElementById("field-photo-note"),
    inputNewName: document.getElementById("input-new-name"),
    inputNewDob: document.getElementById("input-new-dob"),
    errorNewName: document.getElementById("error-new-name"),
    errorNewDob: document.getElementById("error-new-dob"),
    btnStep2Back: document.getElementById("btn-step2-back"),
    btnStep2Next: document.getElementById("btn-step2-next"),

    // Step 3
    step3Error: document.getElementById("step3-error"),
    step3ErrorText: document.getElementById("step3-error-text"),
    maxSizeLabel: document.getElementById("max-size-label"),
    docTypeSelect: document.getElementById("doc-type-select"),
    errorDocType: document.getElementById("error-doc-type"),
    supportDocSection: document.getElementById("support-doc-section"),
    supportDropzone: document.getElementById("support-dropzone"),
    inputSupportDoc: document.getElementById("input-support-doc"),
    supportFileError: document.getElementById("support-file-error"),
    supportPreviewCard: document.getElementById("support-preview-card"),
    supportThumbWrap: document.getElementById("support-thumb-wrap"),
    supportFullPreview: document.getElementById("support-full-preview"),
    supportFileName: document.getElementById("support-file-name"),
    supportFileSize: document.getElementById("support-file-size"),
    reuploadSupportDoc: document.getElementById("reupload-support-doc"),
    facePhotoSection: document.getElementById("face-photo-section"),
    facePreviewBox: document.getElementById("face-preview-box"),
    faceDropzone: document.getElementById("face-dropzone"),
    inputFacePhoto: document.getElementById("input-face-photo"),
    faceFileError: document.getElementById("face-file-error"),
    faceFileMeta: document.getElementById("face-file-meta"),
    faceFileName: document.getElementById("face-file-name"),
    faceFileSize: document.getElementById("face-file-size"),
    reuploadFacePhoto: document.getElementById("reupload-face-photo"),
    btnStep3Back: document.getElementById("btn-step3-back"),
    btnStep3Next: document.getElementById("btn-step3-next"),

    // Step 4
    comparisonContainer: document.getElementById("comparison-container"),
    reviewDocThumb: document.getElementById("review-doc-thumb"),
    reviewDocType: document.getElementById("review-doc-type"),
    reviewDocFile: document.getElementById("review-doc-file"),
    btnStep4Back: document.getElementById("btn-step4-back"),
    btnSubmitApp: document.getElementById("btn-submit-application"),
    submitSpinner: document.getElementById("submit-spinner"),
    submitBtnText: document.getElementById("submit-btn-text"),

    // Success & Email Modal
    successStatus: document.getElementById("success-status"),
    successEmail: document.getElementById("success-email"),
    successRefId: document.getElementById("success-ref-id"),
    submittedSummaryCard: document.getElementById("submitted-summary-card"),
    btnPreviewEmail: document.getElementById("btn-preview-email"),
    btnDownloadReceipt: document.getElementById("btn-download-receipt"),
    modalEmailPreview: document.getElementById("modal-email-preview"),
    emailPreviewBody: document.getElementById("email-preview-body"),
    closeEmailModal: document.getElementById("close-email-modal"),
    closeEmailModalFooter: document.getElementById("close-email-modal-footer"),

    // Dev Controls
    devToggleWidget: document.getElementById("dev-toggle-widget"),
    devPanel: document.getElementById("dev-panel"),
    devCloseBtn: document.getElementById("dev-close-btn"),
    devTogglePortal: document.getElementById("dev-toggle-portal"),
    devToggleDeadline: document.getElementById("dev-toggle-deadline"),
    devExpireSession: document.getElementById("dev-expire-session"),
    devResetSubmission: document.getElementById("dev-reset-submission"),
    devEmailSubmitted: document.getElementById("dev-email-submitted"),
    devEmailApproved: document.getElementById("dev-email-approved"),
    devEmailRejected: document.getElementById("dev-email-rejected")
  };

  // -------------------------------------------------------------------------
  // 4. Utility Helpers
  // -------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return "—";
    const parts = isoDate.split("-");
    if (parts.length !== 3) return isoDate;
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function pad2(n) {
    return String(Math.max(0, n)).padStart(2, "0");
  }

  // -------------------------------------------------------------------------
  // 5. Populate Profile & Logout
  // -------------------------------------------------------------------------
  function populateExamineeProfile() {
    el.navAvatar.src = examinee.photoUrl;
    el.navName.textContent = examinee.name;
    el.navId.textContent = examinee.examineeId;

    el.profilePhoto.src = examinee.photoUrl;
    el.profileName.textContent = examinee.name;
    el.profileId.textContent = examinee.examineeId;
    el.profileDob.textContent = examinee.dob;
    el.profileEmail.textContent = examinee.email;
    el.profilePhone.textContent = examinee.phone;

    el.step2CurrentName.textContent = examinee.name;
    el.step2CurrentDob.textContent = examinee.dob;
    el.maxSizeLabel.textContent = `${PORTAL_CONFIG.maxFileSizeMB} MB`;
  }

  el.logoutBtn.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(REDIRECT_KEY);
    window.location.replace("login.html");
  });

  // -------------------------------------------------------------------------
  // 6. Countdown Timer & Blocking Status Modals (Priority Order)
  // -------------------------------------------------------------------------
  function updatePortalStatusAndCountdown() {
    const now = Date.now();
    const remainingMs = Math.max(0, portalState.deadlineMs - now);

    // Format deadline display
    const deadlineDate = new Date(portalState.deadlineMs);
    el.deadlineFormatted.textContent = deadlineDate.toLocaleString("en-US", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    // Update countdown digits
    const totalSeconds = Math.floor(remainingMs / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    el.cdDays.textContent = pad2(days);
    el.cdHours.textContent = pad2(hours);
    el.cdMinutes.textContent = pad2(minutes);
    el.cdSeconds.textContent = pad2(seconds);

    // Priority 1: Portal Disabled by Admin
    if (!portalState.isPortalActive) {
      el.modalDisabled.classList.remove("hidden");
      el.modalExpired.classList.add("hidden");
      el.portalShell.setAttribute("inert", "");
      el.portalShell.setAttribute("aria-hidden", "true");
      return;
    }

    // Priority 2: Deadline Expired (while portal is active)
    if (remainingMs <= 0) {
      el.modalDisabled.classList.add("hidden");
      el.modalExpired.classList.remove("hidden");
      el.portalShell.setAttribute("inert", "");
      el.portalShell.setAttribute("aria-hidden", "true");
      return;
    }

    // Portal Active & Deadline Open
    el.modalDisabled.classList.add("hidden");
    el.modalExpired.classList.add("hidden");
    el.portalShell.removeAttribute("inert");
    el.portalShell.removeAttribute("aria-hidden");
  }

  // -------------------------------------------------------------------------
  // 7. Visual Stepper & Step Navigation
  // -------------------------------------------------------------------------
  const STEP_META = [
    { num: 1, label: "Personal Info" },
    { num: 2, label: "Correction Type" },
    { num: 3, label: "Documents" },
    { num: 4, label: "Review & Submit" }
  ];

  function renderStepper() {
    el.stepperList.innerHTML = "";
    const effectiveStep = wizardState.currentStep === "success" ? 5 : wizardState.currentStep;

    STEP_META.forEach((step) => {
      const isCompleted = effectiveStep > step.num;
      const isCurrent = effectiveStep === step.num;
      const canClick =
        wizardState.currentStep !== "success" &&
        step.num <= wizardState.highestVisitedStep &&
        step.num !== wizardState.currentStep;

      const li = document.createElement("li");
      li.className = "flex flex-col items-center text-center";

      const badgeClasses = isCompleted
        ? "bg-emerald-600 text-white ring-emerald-600/20"
        : isCurrent
          ? "bg-indigo-600 text-white ring-4 ring-indigo-500/20"
          : "bg-white text-slate-500 border border-slate-300";

      const labelClasses = isCurrent
        ? "text-indigo-700 font-semibold"
        : isCompleted
          ? "text-emerald-700 font-medium"
          : "text-slate-500 font-medium";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !canClick;
      btn.className = `group flex flex-col items-center focus:outline-none ${canClick ? "cursor-pointer" : "cursor-default"
        }`;
      btn.innerHTML = `
        <span class="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold transition ${badgeClasses}">
          ${isCompleted
          ? `<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>`
          : step.num
        }
        </span>
        <span class="mt-1.5 text-[11px] sm:text-xs leading-tight ${labelClasses}">${step.label}</span>
      `;

      if (canClick) {
        btn.addEventListener("click", () => goToStep(step.num));
      }

      li.appendChild(btn);
      el.stepperList.appendChild(li);
    });
  }

  function goToStep(stepKey) {
    wizardState.currentStep = stepKey;
    if (typeof stepKey === "number" && stepKey > wizardState.highestVisitedStep) {
      wizardState.highestVisitedStep = stepKey;
    }

    Object.entries(el.stepPanels).forEach(([key, panel]) => {
      if (String(key) === String(stepKey)) {
        panel.classList.remove("hidden");
        panel.classList.add("step-panel-active");
      } else {
        panel.classList.add("hidden");
        panel.classList.remove("step-panel-active");
      }
    });

    if (stepKey === 3) {
      syncStep3ConditionalUI();
    } else if (stepKey === 4) {
      renderStep4Comparison();
    }

    renderStepper();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // -------------------------------------------------------------------------
  // 8. Step 1 Handlers
  // -------------------------------------------------------------------------
  el.btnStep1Next.addEventListener("click", () => goToStep(2));

  // -------------------------------------------------------------------------
  // 9. Step 2 Handlers (Multi-Select & Dynamic Inputs)
  // -------------------------------------------------------------------------
  function setFieldError(inputEl, errorEl, hasError) {
    errorEl.classList.toggle("hidden", !hasError);
    inputEl.classList.toggle("border-rose-400", hasError);
    inputEl.classList.toggle("border-slate-300", !hasError);
  }

  function hideStep2Error() {
    el.step2Error.classList.add("hidden");
    setFieldError(el.inputNewName, el.errorNewName, false);
    setFieldError(el.inputNewDob, el.errorNewDob, false);
  }

  function showStep2Error(msg) {
    el.step2ErrorText.textContent = msg;
    el.step2Error.classList.remove("hidden");
  }

  function applyCorrectionCardStyle(cardEl, indicatorEl, dotEl, isSelected) {
    cardEl.classList.toggle("border-cyan-500", isSelected);
    cardEl.classList.toggle("bg-cyan-50/40", isSelected);
    cardEl.classList.toggle("ring-2", isSelected);
    cardEl.classList.toggle("ring-cyan-200/70", isSelected);
    cardEl.classList.toggle("border-slate-200", !isSelected);
    cardEl.classList.toggle("bg-white", !isSelected);

    indicatorEl.classList.toggle("border-blue-600", isSelected);
    indicatorEl.classList.toggle("border-slate-400", !isSelected);
    dotEl.classList.toggle("hidden", !isSelected);
  }

  function syncStep2UI() {
    wizardState.selectedTypes.name = el.chkName.checked;
    wizardState.selectedTypes.dob = el.chkDob.checked;
    wizardState.selectedTypes.photo = el.chkPhoto.checked;

    applyCorrectionCardStyle(
      el.cardTypeName,
      document.getElementById("indicator-name"),
      document.getElementById("dot-name"),
      el.chkName.checked
    );
    el.fieldNewNameWrap.classList.toggle("hidden", !el.chkName.checked);

    applyCorrectionCardStyle(
      el.cardTypeDob,
      document.getElementById("indicator-dob"),
      document.getElementById("dot-dob"),
      el.chkDob.checked
    );
    el.fieldNewDobWrap.classList.toggle("hidden", !el.chkDob.checked);

    applyCorrectionCardStyle(
      el.cardTypePhoto,
      document.getElementById("indicator-photo"),
      document.getElementById("dot-photo"),
      el.chkPhoto.checked
    );
    el.fieldPhotoNote.classList.toggle("hidden", !el.chkPhoto.checked);
    const showNameDobWarning = (el.chkName.checked || el.chkDob.checked) && !el.chkPhoto.checked;
    el.fieldNameDobNote.classList.toggle("hidden", !showNameDobWarning);

    hideStep2Error();
  }

  [el.chkName, el.chkDob, el.chkPhoto].forEach((chk) => {
    chk.addEventListener("change", syncStep2UI);
  });

  function validateHumanName(raw) {
    const normalized = raw.trim().replace(/\s+/g, " ").toUpperCase();
    if (!normalized) {
      return { valid: false, error: "Please enter your Correct Full Name." };
    }
    if (normalized.length < 2 || normalized.length > 100) {
      return { valid: false, error: "Full name must be between 2 and 100 characters." };
    }
    if (!/^[A-Z][A-Z .'-]*$/.test(normalized) || (normalized.match(/[A-Z]/g) || []).length < 2) {
      return {
        valid: false,
        error: "Are you sure you typed your name correctly?"
      };
    }
    return { valid: true, value: normalized };
  }

  el.inputNewName.addEventListener("input", () => {
    const start = el.inputNewName.selectionStart;
    const end = el.inputNewName.selectionEnd;
    el.inputNewName.value = el.inputNewName.value.toUpperCase();
    if (typeof start === "number" && typeof end === "number") {
      el.inputNewName.setSelectionRange(start, end);
    }
    wizardState.newName = el.inputNewName.value.trim().replace(/\s+/g, " ");
    hideStep2Error();
  });

  el.inputNewDob.addEventListener("change", () => {
    wizardState.newDobISO = el.inputNewDob.value;
    hideStep2Error();
  });

  el.btnStep2Back.addEventListener("click", () => goToStep(1));

  el.btnStep2Next.addEventListener("click", () => {
    const { name, dob, photo } = wizardState.selectedTypes;
    if (!name && !dob && !photo) {
      showStep2Error("Please select at least one correction type to continue.");
      return;
    }

    let firstInvalidEl = null;

    if (name) {
      const nameCheck = validateHumanName(el.inputNewName.value);
      if (!nameCheck.valid) {
        el.errorNewName.textContent = nameCheck.error;
        setFieldError(el.inputNewName, el.errorNewName, true);
        firstInvalidEl = firstInvalidEl || el.inputNewName;
      } else {
        el.inputNewName.value = nameCheck.value;
        setFieldError(el.inputNewName, el.errorNewName, false);
        wizardState.newName = nameCheck.value;
      }
    }

    if (dob) {
      const val = el.inputNewDob.value;
      if (!val) {
        setFieldError(el.inputNewDob, el.errorNewDob, true);
        firstInvalidEl = firstInvalidEl || el.inputNewDob;
      } else {
        setFieldError(el.inputNewDob, el.errorNewDob, false);
        wizardState.newDobISO = val;
      }
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
      return;
    }

    hideStep2Error();
    goToStep(3);
  });

  // -------------------------------------------------------------------------
  // 10. Step 3 Handlers (Conditional Document Dropdown & 5 MB File Validation)
  // -------------------------------------------------------------------------
  const ALL_DOC_OPTIONS = [
    { value: "NID", label: "National ID Card (NID)" },
    { value: "Passport", label: "Passport" },
    { value: "English Birth Certificate", label: "English Birth Certificate" }
  ];

  function syncStep3ConditionalUI() {
    const isPhotoSelected = wizardState.selectedTypes.photo;
    const allowedOptions = isPhotoSelected
      ? ALL_DOC_OPTIONS.filter((opt) => opt.value === "NID" || opt.value === "Passport")
      : ALL_DOC_OPTIONS;

    // Reset selection if "English Birth Certificate" was previously chosen and Photo is now selected
    if (isPhotoSelected && wizardState.docType === "English Birth Certificate") {
      wizardState.docType = "";
    }

    el.docTypeSelect.innerHTML = '<option value="">-- Select Document Type --</option>';
    allowedOptions.forEach((opt) => {
      const optionEl = document.createElement("option");
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      if (wizardState.docType === opt.value) {
        optionEl.selected = true;
      }
      el.docTypeSelect.appendChild(optionEl);
    });

    syncStep3UploadVisibility();
    clearStep3Errors();
  }

  function clearStep3Errors() {
    el.step3Error.classList.add("hidden");
    setFieldError(el.docTypeSelect, el.errorDocType, false);
    el.supportFileError.classList.add("hidden");
    el.supportDropzone.classList.remove("border-rose-400");
    el.supportDropzone.classList.add("border-slate-300");
    el.faceFileError.classList.add("hidden");
    el.faceDropzone.classList.remove("border-rose-400");
    el.faceDropzone.classList.add("border-slate-300");
  }

  function syncStep3UploadVisibility() {
    const hasDocType = Boolean(wizardState.docType);
    const isPhotoSelected = wizardState.selectedTypes.photo;
    el.supportDocSection.classList.toggle("hidden", !hasDocType);
    el.facePhotoSection.classList.toggle("hidden", !(hasDocType && isPhotoSelected));
  }

  el.docTypeSelect.addEventListener("change", () => {
    wizardState.docType = el.docTypeSelect.value;
    syncStep3UploadVisibility();
    clearStep3Errors();
  });

  function validateFile(file, allowedExtensions) {
    if (!file) return { valid: false, error: "No file selected." };

    const ext = file.name.split(".").pop().toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Invalid file type (.${ext}). Allowed: ${allowedExtensions.map((e) => "." + e).join(", ")}.`
      };
    }

    if (file.size > MAX_BYTES) {
      return {
        valid: false,
        error: `File "${file.name}" (${formatBytes(file.size)}) exceeds the strict ${PORTAL_CONFIG.maxFileSizeMB} MB limit.`
      };
    }

    return { valid: true };
  }

  function handleSupportFileSelection(file) {
    el.supportFileError.classList.add("hidden");
    el.supportDropzone.classList.remove("border-rose-400");
    el.supportDropzone.classList.add("border-slate-300");
    el.step3Error.classList.add("hidden");

    const check = validateFile(file, ["jpg", "jpeg", "png", "pdf"]);
    if (!check.valid) {
      el.inputSupportDoc.value = "";
      el.supportFileError.textContent = check.error;
      el.supportFileError.classList.remove("hidden");
      return;
    }

    if (wizardState.supportPreviewUrl) {
      URL.revokeObjectURL(wizardState.supportPreviewUrl);
    }

    wizardState.supportFile = file;
    wizardState.supportPreviewUrl = URL.createObjectURL(file);

    el.supportFileName.textContent = file.name;
    el.supportFileSize.textContent = formatBytes(file.size);

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      el.supportThumbWrap.innerHTML = `
        <div class="flex flex-col items-center justify-center text-rose-600">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
          </svg>
          <span class="text-[8px] font-bold uppercase">PDF</span>
        </div>
      `;
      el.supportFullPreview.innerHTML = `
        <div class="p-2 sm:p-3 space-y-2">
          <iframe src="${wizardState.supportPreviewUrl}" title="Supporting document PDF preview" class="w-full h-72 sm:h-96 rounded-lg border border-slate-200 bg-white"></iframe>
          <div class="flex justify-end">
            <a href="${wizardState.supportPreviewUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
              <span>Open PDF in new tab</span>
              <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
              </svg>
            </a>
          </div>
        </div>
      `;
    } else {
      el.supportThumbWrap.innerHTML = `<img src="${wizardState.supportPreviewUrl}" alt="Supporting document thumbnail" class="w-full h-full object-cover" />`;
      el.supportFullPreview.innerHTML = `
        <div class="p-2 flex justify-center">
          <img src="${wizardState.supportPreviewUrl}" alt="Supporting document full preview" class="w-full max-h-[340px] sm:max-h-[440px] object-contain rounded-lg" />
        </div>
      `;
    }

    el.supportDropzone.classList.add("hidden");
    el.supportPreviewCard.classList.remove("hidden");
  }

  function handleFaceFileSelection(file) {
    el.faceFileError.classList.add("hidden");
    el.faceDropzone.classList.remove("border-rose-400");
    el.faceDropzone.classList.add("border-slate-300");
    el.step3Error.classList.add("hidden");

    const check = validateFile(file, ["jpg", "jpeg", "png"]);
    if (!check.valid) {
      el.inputFacePhoto.value = "";
      el.faceFileError.textContent = check.error;
      el.faceFileError.classList.remove("hidden");
      return;
    }

    if (wizardState.facePreviewUrl) {
      URL.revokeObjectURL(wizardState.facePreviewUrl);
    }

    wizardState.faceFile = file;
    wizardState.facePreviewUrl = URL.createObjectURL(file);

    el.facePreviewBox.innerHTML = `<img src="${wizardState.facePreviewUrl}" alt="New face photo passport preview" class="w-full h-full object-cover" />`;
    el.faceFileName.textContent = file.name;
    el.faceFileSize.textContent = formatBytes(file.size);
    el.faceDropzone.classList.add("hidden");
    el.faceFileMeta.classList.remove("hidden");
  }

  function bindDropzone(dropzoneEl, inputEl, onFile) {
    dropzoneEl.addEventListener("click", () => inputEl.click());
    dropzoneEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        inputEl.click();
      }
    });

    inputEl.addEventListener("change", () => {
      if (inputEl.files && inputEl.files[0]) {
        onFile(inputEl.files[0]);
      }
    });

    dropzoneEl.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzoneEl.classList.add("border-indigo-500", "bg-indigo-50/70");
    });

    dropzoneEl.addEventListener("dragleave", () => {
      dropzoneEl.classList.remove("border-indigo-500", "bg-indigo-50/70");
    });

    dropzoneEl.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzoneEl.classList.remove("border-indigo-500", "bg-indigo-50/70");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        onFile(e.dataTransfer.files[0]);
      }
    });
  }

  bindDropzone(el.supportDropzone, el.inputSupportDoc, handleSupportFileSelection);
  bindDropzone(el.faceDropzone, el.inputFacePhoto, handleFaceFileSelection);

  function resetSupportUpload() {
    if (wizardState.supportPreviewUrl) URL.revokeObjectURL(wizardState.supportPreviewUrl);
    wizardState.supportFile = null;
    wizardState.supportPreviewUrl = null;
    el.inputSupportDoc.value = "";
    el.supportFullPreview.innerHTML = "";
    el.supportPreviewCard.classList.add("hidden");
    el.supportDropzone.classList.remove("hidden");
    el.supportFileError.classList.add("hidden");
  }

  function resetFaceUpload() {
    if (wizardState.facePreviewUrl) URL.revokeObjectURL(wizardState.facePreviewUrl);
    wizardState.faceFile = null;
    wizardState.facePreviewUrl = null;
    el.inputFacePhoto.value = "";
    el.faceFileMeta.classList.add("hidden");
    el.faceDropzone.classList.remove("hidden");
    el.faceFileError.classList.add("hidden");
    el.facePreviewBox.innerHTML = `
      <svg class="w-10 h-10 text-slate-300" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
      </svg>
      <span class="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">Passport Size</span>
    `;
  }

  el.reuploadSupportDoc.addEventListener("click", () => {
    el.inputSupportDoc.click();
  });

  el.reuploadFacePhoto.addEventListener("click", () => {
    el.inputFacePhoto.click();
  });

  el.btnStep3Back.addEventListener("click", () => goToStep(2));

  el.btnStep3Next.addEventListener("click", () => {
    clearStep3Errors();

    if (!wizardState.docType) {
      setFieldError(el.docTypeSelect, el.errorDocType, true);
      el.docTypeSelect.focus();
      return;
    }

    let firstInvalidEl = null;

    if (!wizardState.supportFile) {
      el.supportFileError.textContent = "Please upload your supporting document.";
      el.supportFileError.classList.remove("hidden");
      el.supportDropzone.classList.remove("border-slate-300");
      el.supportDropzone.classList.add("border-rose-400");
      firstInvalidEl = firstInvalidEl || el.supportDropzone;
    }

    if (wizardState.selectedTypes.photo && !wizardState.faceFile) {
      el.faceFileError.textContent = "Please upload your new face photo.";
      el.faceFileError.classList.remove("hidden");
      el.faceDropzone.classList.remove("border-slate-300");
      el.faceDropzone.classList.add("border-rose-400");
      firstInvalidEl = firstInvalidEl || el.faceDropzone;
    }

    if (firstInvalidEl) {
      firstInvalidEl.focus();
      return;
    }

    goToStep(4);
  });

  // -------------------------------------------------------------------------
  // 11. Step 4 Handlers (Before vs After Comparison & Mock Submission)
  // -------------------------------------------------------------------------
  function renderStep4Comparison() {
    const blocks = [];

    if (wizardState.selectedTypes.name) {
      blocks.push(`
        <div class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div class="flex items-center justify-between mb-3">
            <span class="text-xs font-bold uppercase tracking-wider text-indigo-600">Full Name</span>
            <span class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">Modified</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <p class="text-[11px] font-medium text-slate-400 uppercase">Current</p>
              <p class="text-sm font-medium text-slate-600 line-through mt-0.5">${escapeHtml(examinee.name)}</p>
            </div>
            <div class="rounded-xl bg-emerald-50/60 border border-emerald-200 p-3">
              <p class="text-[11px] font-medium text-emerald-600 uppercase">Requested New</p>
              <p class="text-sm font-bold text-slate-900 mt-0.5">${escapeHtml(wizardState.newName)}</p>
            </div>
          </div>
        </div>
      `);
    }

    if (wizardState.selectedTypes.dob) {
      blocks.push(`
        <div class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div class="flex items-center justify-between mb-3">
            <span class="text-xs font-bold uppercase tracking-wider text-indigo-600">Date of Birth</span>
            <span class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">Modified</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <p class="text-[11px] font-medium text-slate-400 uppercase">Current</p>
              <p class="text-sm font-medium text-slate-600 line-through mt-0.5">${escapeHtml(examinee.dob)}</p>
            </div>
            <div class="rounded-xl bg-emerald-50/60 border border-emerald-200 p-3">
              <p class="text-[11px] font-medium text-emerald-600 uppercase">Requested New</p>
              <p class="text-sm font-bold text-slate-900 mt-0.5">${escapeHtml(formatDateDisplay(wizardState.newDobISO))}</p>
            </div>
          </div>
        </div>
      `);
    }

    if (wizardState.selectedTypes.photo) {
      blocks.push(`
        <div class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div class="flex items-center justify-between mb-4">
            <span class="text-xs font-bold uppercase tracking-wider text-indigo-600">Examinee Photo</span>
            <span class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">Modified</span>
          </div>
          <div class="grid grid-cols-2 gap-4 items-center">
            <div class="flex flex-col items-center rounded-xl bg-slate-50 border border-slate-200/70 p-4">
              <p class="text-[11px] font-medium text-slate-400 uppercase mb-2.5">Current Photo</p>
              <img src="${examinee.photoUrl}" alt="Current examinee photo" class="w-24 h-24 rounded-full object-cover ring-2 ring-slate-200" />
            </div>
            <div class="flex flex-col items-center rounded-xl bg-emerald-50/60 border border-emerald-200 p-4">
              <p class="text-[11px] font-medium text-emerald-600 uppercase mb-2.5">New Face Photo</p>
              <img src="${wizardState.facePreviewUrl}" alt="New examinee photo" class="w-24 h-30 aspect-[4/5] rounded-xl object-cover ring-2 ring-emerald-400" />
            </div>
          </div>
        </div>
      `);
    }

    el.comparisonContainer.innerHTML = blocks.join("");

    // Supporting doc summary
    el.reviewDocType.textContent = wizardState.docType;
    el.reviewDocFile.textContent = `${wizardState.supportFile.name} (${formatBytes(wizardState.supportFile.size)})`;
    el.reviewDocThumb.innerHTML = el.supportThumbWrap.innerHTML;
  }

  el.btnStep4Back.addEventListener("click", () => goToStep(3));

  const SUBMISSION_KEY = `examinee_correction_submitted_${examinee.examineeId}`;

  function getSavedSubmission() {
    try {
      const raw = localStorage.getItem(SUBMISSION_KEY);
      if (!raw) return examinee.submittedCorrection || null;
      return JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }

  function saveSubmission(sub) {
    localStorage.setItem(SUBMISSION_KEY, JSON.stringify(sub));
  }

  function showSubmittedStatus(sub) {
    wizardState.lastSubmission = sub;
    el.successStatus.textContent = sub.status || "Pending Review";
    el.successEmail.textContent = sub.email || examinee.email;
    el.successRefId.textContent = sub.referenceId;

    const changeRows = [];
    if (sub.changes && sub.changes.name) {
      changeRows.push(`
        <div class="flex flex-col sm:flex-row sm:justify-between gap-1 py-2 border-b border-slate-200/70">
          <span class="text-slate-500 font-medium">Full Name</span>
          <span class="font-semibold text-slate-900">${escapeHtml(sub.changes.name.current)} &rarr; ${escapeHtml(sub.changes.name.requested)}</span>
        </div>
      `);
    }
    if (sub.changes && sub.changes.dob) {
      changeRows.push(`
        <div class="flex flex-col sm:flex-row sm:justify-between gap-1 py-2 border-b border-slate-200/70">
          <span class="text-slate-500 font-medium">Date of Birth</span>
          <span class="font-semibold text-slate-900">${escapeHtml(examinee.dob)} &rarr; ${escapeHtml(formatDateDisplay(sub.changes.dob.requested))}</span>
        </div>
      `);
    }
    if (sub.changes && sub.changes.photo) {
      changeRows.push(`
        <div class="flex flex-col sm:flex-row sm:justify-between gap-1 py-2 border-b border-slate-200/70">
          <span class="text-slate-500 font-medium">Examinee Photo</span>
          <span class="font-semibold text-slate-900">New photo (${escapeHtml(sub.changes.photo.newFileName)})</span>
        </div>
      `);
    }

    el.submittedSummaryCard.innerHTML = `
      <div class="flex items-center justify-between pb-2 border-b border-slate-200">
        <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Submitted Correction Summary</span>
        <span class="text-xs text-slate-500">${new Date(sub.submittedAt).toLocaleString()}</span>
      </div>
      <div>${changeRows.join("")}</div>
      <div class="flex flex-col sm:flex-row sm:justify-between gap-1 pt-1">
        <span class="text-slate-500 font-medium">Supporting Document</span>
        <span class="font-semibold text-slate-900">${escapeHtml(sub.supportingDocumentType)} (${escapeHtml(sub.supportingDocumentFile)})</span>
      </div>
      ${sub.adminNote
        ? `
        <div class="mt-2 rounded-xl border ${sub.status === "Rejected" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"} p-3 text-xs">
          <span class="font-bold uppercase tracking-wider block mb-0.5">${sub.status === "Rejected" ? "Rejection Reason" : "Reviewer Note"}</span>
          <span>${escapeHtml(sub.adminNote)}</span>
        </div>
      `
        : ""
      }
    `;

    el.stepperHeader.classList.add("hidden");
    goToStep("success");
  }

  el.btnSubmitApp.addEventListener("click", () => {
    // Guard against submitting if portal became inactive, expired, or already submitted
    if (!portalState.isPortalActive || portalState.deadlineMs <= Date.now()) {
      updatePortalStatusAndCountdown();
      return;
    }
    const existing = getSavedSubmission();
    if (existing) {
      showSubmittedStatus(existing);
      return;
    }

    el.btnSubmitApp.disabled = true;
    el.submitSpinner.classList.remove("hidden");
    el.submitBtnText.textContent = "Submitting Application...";

    const refId = `COR-2026-${Math.floor(100000 + Math.random() * 900000)}`;
    const submittedAt = new Date().toISOString();

    const requestedChanges = {};
    if (wizardState.selectedTypes.name) {
      requestedChanges.name = { current: examinee.name, requested: wizardState.newName };
    }
    if (wizardState.selectedTypes.dob) {
      requestedChanges.dob = {
        current: examinee.dobISO,
        requested: wizardState.newDobISO
      };
    }
    if (wizardState.selectedTypes.photo) {
      requestedChanges.photo = {
        currentUrl: examinee.photoUrl,
        newFileName: wizardState.faceFile.name,
        newFileSize: wizardState.faceFile.size
      };
    }

    const jsonPayload = {
      referenceId: refId,
      status: "Pending Review",
      examineeId: examinee.examineeId,
      examineeName: examinee.name,
      email: examinee.email,
      phone: examinee.phone,
      submittedAt: submittedAt,
      correctionTypes: Object.keys(wizardState.selectedTypes).filter((k) => wizardState.selectedTypes[k]),
      changes: requestedChanges,
      supportingDocumentType: wizardState.docType,
      supportingDocumentFile: wizardState.supportFile.name
    };

    const formData = new FormData();
    formData.append("payload", JSON.stringify(jsonPayload));
    formData.append("supportingDocument", wizardState.supportFile);
    if (wizardState.faceFile) {
      formData.append("newFacePhoto", wizardState.faceFile);
    }

    // TODO: Replace with fetch('/api/submit-correction.php', { method: 'POST', body: formData })
    console.log("[Correction Portal] Prepared JSON Payload:", jsonPayload);
    console.log("[Correction Portal] Prepared FormData entries:", Array.from(formData.entries()));

    setTimeout(() => {
      el.btnSubmitApp.disabled = false;
      el.submitSpinner.classList.add("hidden");
      el.submitBtnText.textContent = "Submit Correction Application";

      saveSubmission(jsonPayload);
      showSubmittedStatus(jsonPayload);
    }, 1000);
  });

  // -------------------------------------------------------------------------
  // 12. Success Screen: Modern Email Preview (Submitted / Approved / Rejected)
  // -------------------------------------------------------------------------
  function buildSampleSubmissionForEmail(variant) {
    if (wizardState.lastSubmission) {
      return {
        ...wizardState.lastSubmission,
        adminNote:
          wizardState.lastSubmission.adminNote ||
          (variant === "rejected"
            ? "Uploaded supporting document is blurry and unreadable. Please upload a clear scan of your NID or Passport."
            : variant === "approved"
              ? "Verified against your submitted National ID Card (NID)."
              : "")
      };
    }

    return {
      referenceId: "COR-2026-482910",
      examineeId: examinee.examineeId,
      email: examinee.email,
      submittedAt: new Date().toISOString(),
      reviewedAt: new Date().toISOString(),
      changes: {
        name: { current: examinee.name, requested: `${examinee.name} KHAN` },
        dob: { current: examinee.dobISO, requested: "2001-12-25" },
        photo: {
          currentUrl: examinee.photoUrl,
          currentFileName: `${examinee.examineeId}_old_photo.jpg`,
          newFileName: "new_passport_photo.jpg"
        }
      },
      supportingDocumentType: "NID",
      supportingDocumentFile: "nid_front_back.jpg",
      adminNote:
        variant === "rejected"
          ? "Uploaded supporting document is blurry and unreadable. Please upload a clear scan of your NID or Passport."
          : variant === "approved"
            ? "Verified against your submitted National ID Card (NID)."
            : ""
    };
  }

  function openModernEmailModal(variant, sub) {
    const data = sub || buildSampleSubmissionForEmail(variant);
    const cfg = {
      submitted: {
        modalTitle: "Submitted Confirmation Email Design",
        subject: `[${data.examineeId}] Correction Application Submitted`,
        headerBg: "linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)",
        title: "Correction Application Submitted",
        badgeText: "STATUS: PENDING REVIEW",
        badgeStyle: "background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;",
        intro: `Your Examinee Information Correction Application for Examinee Number <strong style="font-family:monospace;color:#0f172a;">${escapeHtml(data.examineeId)}</strong> has been successfully received and queued for administrative verification.`,
        noteTitle: "",
        noteStyle: ""
      },
      approved: {
        modalTitle: "Approved Notification Email Design",
        subject: `[${data.examineeId}] Correction Application Approved`,
        headerBg: "linear-gradient(135deg, #059669 0%, #0d9488 100%)",
        title: "Correction Request Approved",
        badgeText: "STATUS: APPROVED",
        badgeStyle: "background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;",
        intro: `Great news! Your Examinee Information Correction Application for Examinee Number <strong style="font-family:monospace;color:#0f172a;">${escapeHtml(data.examineeId)}</strong> has been <strong>approved</strong>. Your official examinee record has been updated.`,
        noteTitle: "Reviewer Note",
        noteStyle: "background:#f8fafc;border:1px solid #e2e8f0;color:#475569;"
      },
      rejected: {
        modalTitle: "Rejected Notification Email Design",
        subject: `[${data.examineeId}] Correction Application Rejected`,
        headerBg: "linear-gradient(135deg, #e11d48 0%, #be123c 100%)",
        title: "Correction Request Rejected",
        badgeText: "STATUS: REJECTED",
        badgeStyle: "background:#fff1f2;color:#be123c;border:1px solid #fecdd3;",
        intro: `We regret to inform you that your Examinee Information Correction Application for Examinee Number <strong style="font-family:monospace;color:#0f172a;">${escapeHtml(data.examineeId)}</strong> has been <strong>rejected</strong> after verification.`,
        noteTitle: "Reason for Rejection",
        noteStyle: "background:#fff1f2;border:1px solid #fecdd3;color:#be123c;"
      }
    }[variant];

    const changeRows = [];
    if (data.changes && data.changes.name) {
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Full Name</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;text-decoration:line-through;">${escapeHtml(data.changes.name.current)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(data.changes.name.requested)}</td>
        </tr>
      `);
    }
    if (data.changes && data.changes.dob) {
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Date of Birth</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;text-decoration:line-through;">${escapeHtml(formatDateDisplay(data.changes.dob.current))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(formatDateDisplay(data.changes.dob.requested))}</td>
        </tr>
      `);
    }
    if (data.changes && data.changes.photo) {
      const oldFile = data.changes.photo.currentFileName || `${data.examineeId}_old_photo.jpg`;
      changeRows.push(`
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">Examinee Photo</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;font-family:monospace;text-decoration:line-through;">${escapeHtml(oldFile)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-family:monospace;font-weight:600;">${escapeHtml(data.changes.photo.newFileName)}</td>
        </tr>
      `);
    }

    const noteBlock =
      cfg.noteTitle && data.adminNote
        ? `
        <div style="margin-top:18px;padding:14px 16px;border-radius:12px;${cfg.noteStyle}">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;">${cfg.noteTitle}</p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#1e293b;">${escapeHtml(data.adminNote)}</p>
        </div>
      `
        : "";

    document.getElementById("email-modal-title").textContent = cfg.modalTitle;
    el.emailPreviewBody.innerHTML = `
      <div class="rounded-xl bg-white border border-slate-200 px-4 py-3 text-xs space-y-1 mb-4">
        <p><span class="text-slate-400">From:</span> <span class="font-medium text-slate-800">no-reply@examboard.gov.bd</span></p>
        <p><span class="text-slate-400">To:</span> <span class="font-medium text-slate-800">${escapeHtml(data.email)}</span></p>
        <p><span class="text-slate-400">Subject:</span> <span class="font-semibold text-slate-900">${escapeHtml(cfg.subject)}</span></p>
      </div>

      <div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 25px -5px rgba(15,23,42,0.08);">
        <div style="background:${cfg.headerBg};padding:26px 26px 22px;color:#ffffff;">
          <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;opacity:0.9;">Examinee Information Correction Portal</p>
          <h1 style="margin:0;font-size:21px;font-weight:800;line-height:1.25;">${cfg.title}</h1>
        </div>
        <div style="padding:26px;">
          <div style="display:inline-block;padding:5px 12px;border-radius:999px;${cfg.badgeStyle}font-size:12px;font-weight:700;margin-bottom:16px;">
            ${cfg.badgeText}
          </div>
          <p style="margin:0 0 10px 0;font-size:14px;color:#334155;line-height:1.6;">
            Dear <strong style="color:#0f172a;">${escapeHtml(examinee.name)}</strong>,
          </p>
          <p style="margin:0 0 18px 0;font-size:14px;color:#475569;line-height:1.6;">${cfg.intro}</p>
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
          <div style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
            <p style="margin:0;">Examinee ID: <strong style="font-family:monospace;color:#334155;">${escapeHtml(data.examineeId)}</strong> &bull; Document: <strong style="color:#334155;">${escapeHtml(data.supportingDocumentType)}</strong></p>
          </div>
        </div>
        <div style="background:#f8fafc;padding:14px 26px;text-align:center;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;">
          Automated notification from the Examination Authority &bull; Do not reply to this email.
        </div>
      </div>
    `;
    el.modalEmailPreview.classList.remove("hidden");
  }

  function openEmailPreview() {
    const sub = wizardState.lastSubmission;
    if (!sub) return;
    const variant = sub.status === "Approved" ? "approved" : sub.status === "Rejected" ? "rejected" : "submitted";
    openModernEmailModal(variant, sub);
  }

  el.btnPreviewEmail.addEventListener("click", openEmailPreview);
  el.closeEmailModal.addEventListener("click", () => el.modalEmailPreview.classList.add("hidden"));
  el.closeEmailModalFooter.addEventListener("click", () => el.modalEmailPreview.classList.add("hidden"));

  el.btnDownloadReceipt.addEventListener("click", () => {
    const sub = wizardState.lastSubmission;
    if (!sub) return;
    const lines = [
      "EXAMINEE INFORMATION CORRECTION RECEIPT",
      "=========================================",
      `Reference ID   : ${sub.referenceId}`,
      `Examinee Name  : ${examinee.name}`,
      `Examinee ID    : ${sub.examineeId}`,
      `Email          : ${sub.email}`,
      `Submitted At   : ${new Date(sub.submittedAt).toLocaleString()}`,
      `Document Type  : ${sub.supportingDocumentType}`,
      `Document File  : ${sub.supportingDocumentFile}`,
      "",
      "Requested Changes:"
    ];
    if (sub.changes.name) lines.push(`- Name: ${sub.changes.name.current} -> ${sub.changes.name.requested}`);
    if (sub.changes.dob) lines.push(`- DOB : ${examinee.dob} -> ${formatDateDisplay(sub.changes.dob.requested)}`);
    if (sub.changes.photo) lines.push(`- Photo: New face photo (${sub.changes.photo.newFileName})`);

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sub.referenceId}-receipt.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  el.devResetSubmission.addEventListener("click", () => {
    localStorage.removeItem(SUBMISSION_KEY);
    el.chkName.checked = false;
    el.chkDob.checked = false;
    el.chkPhoto.checked = false;
    el.inputNewName.value = "";
    el.inputNewDob.value = "";
    wizardState.newName = "";
    wizardState.newDobISO = "";
    wizardState.docType = "";
    wizardState.lastSubmission = null;
    resetSupportUpload();
    resetFaceUpload();
    wizardState.highestVisitedStep = 1;
    el.stepperHeader.classList.remove("hidden");
    syncStep2UI();
    goToStep(1);
  });

  // -------------------------------------------------------------------------
  // 13. Dev Testing Controls Floating Widget
  // -------------------------------------------------------------------------
  el.devToggleWidget.addEventListener("click", () => {
    el.devPanel.classList.toggle("hidden");
  });
  el.devCloseBtn.addEventListener("click", () => {
    el.devPanel.classList.add("hidden");
  });

  el.devTogglePortal.addEventListener("click", () => {
    portalState.isPortalActive = !portalState.isPortalActive;
    el.devTogglePortal.textContent = portalState.isPortalActive ? "ON" : "OFF";
    el.devTogglePortal.className = portalState.isPortalActive
      ? "rounded-lg px-2.5 py-1 font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 transition"
      : "rounded-lg px-2.5 py-1 font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30 hover:bg-rose-500/30 transition";
    updatePortalStatusAndCountdown();
  });

  el.devToggleDeadline.addEventListener("click", () => {
    portalState.isDeadlineSimulatedExpired = !portalState.isDeadlineSimulatedExpired;
    if (portalState.isDeadlineSimulatedExpired) {
      portalState.deadlineMs = Date.now() - 5000;
      el.devToggleDeadline.textContent = "Restore Deadline";
    } else {
      portalState.deadlineMs = portalState.originalDeadlineMs;
      el.devToggleDeadline.textContent = "Simulate Expired";
    }
    updatePortalStatusAndCountdown();
  });

  el.devEmailSubmitted.addEventListener("click", () => openModernEmailModal("submitted"));
  el.devEmailApproved.addEventListener("click", () => openModernEmailModal("approved"));
  el.devEmailRejected.addEventListener("click", () => openModernEmailModal("rejected"));

  el.devExpireSession.addEventListener("click", () => {
    const expiredSession = {
      ...activeSession,
      expiresAt: Date.now() - 1000
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(expiredSession));
    getValidSession(); // Immediately triggers redirect to login.html?reason=expired
  });

  // -------------------------------------------------------------------------
  // 14. Initialize App
  // -------------------------------------------------------------------------
  populateExamineeProfile();
  renderStepper();
  syncStep2UI();
  updatePortalStatusAndCountdown();
  setInterval(updatePortalStatusAndCountdown, 1000);

  const savedSubmission = getSavedSubmission();
  if (savedSubmission) {
    showSubmittedStatus(savedSubmission);
  }
})();
