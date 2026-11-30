/**
 * Dummy Data & Admin Portal Configuration
 * ---------------------------------------------------------------------------
 * Ready to be replaced with live REST API / PHP & MySQL endpoints.
 * TODO: Replace static constants with fetch('/api/portal-config.php') and
 *       fetch('/api/examinee-profile.php') during backend integration.
 */

const PORTAL_CONFIG = {
  // Simulates an Admin Panel ON/OFF toggle
  isPortalActive: true,

  // ISO 8601 timestamp for the correction submission deadline
  deadlineISO: "2026-12-05T23:59:59+06:00",

  // Maximum allowed upload file size in Megabytes
  maxFileSizeMB: 5,

  // Session lifetime in minutes (for client-side sessionStorage demo)
  sessionDurationMinutes: 60,

  // Key used in sessionStorage
  sessionStorageKey: "examinee_correction_session",
  redirectStorageKey: "examinee_correction_redirect"
};

/**
 * Generates a clean inline SVG data URI avatar so placeholder photos
 * always render reliably without external network dependencies.
 */
function createAvatarDataUri(initials, bgColor, accentColor) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${bgColor}" />
          <stop offset="100%" stop-color="${accentColor}" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill="url(#bg)" rx="100" />
      <circle cx="100" cy="76" r="34" fill="rgba(255,255,255,0.22)" />
      <path d="M40 182c6-34 30-52 60-52s54 18 60 52" fill="rgba(255,255,255,0.22)" />
      <text x="100" y="114" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="52" font-weight="700" fill="#ffffff" letter-spacing="2">${initials}</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const DUMMY_EXAMINEES = [
  {
    examineeId: "26090047450001",
    phone: "013456789012",
    name: "MD. RIAZUL ISLAM",
    dob: "30 Dec 2001",
    dobISO: "2001-12-30",
    email: "examinee@example.com",
    photoUrl: createAvatarDataUri("RI", "#4f46e5", "#3b82f6")
  },
  {
    examineeId: "26090047450002",
    phone: "017123456789",
    name: "FATEMA TUZ ZOHRA",
    dob: "15 May 2002",
    dobISO: "2002-05-15",
    email: "fatema.zohra@example.com",
    photoUrl: createAvatarDataUri("FZ", "#0d9488", "#0284c7")
  }
];

const ADMIN_CONFIG = {
  sessionStorageKey: "examinee_correction_admin_session",
  portalOverrideStorageKey: "examinee_correction_portal_override",
  adminRecordsStorageKey: "examinee_correction_admin_records",
  adminEmailLogStorageKey: "examinee_correction_admin_email_logs",
  sessionDurationMinutes: 120,
  accounts: [
    {
      email: "admin@examboard.gov.bd",
      password: "admin123",
      name: "Chief Controller",
      role: "Super Admin"
    }
  ]
};

const DUMMY_ADMIN_SUBMISSIONS = [
  {
    referenceId: "COR-2026-482910",
    status: "Pending Review",
    examineeId: "26090047450003",
    examineeName: "TANVIR AHMED CHOWDHURY",
    email: "tanvir.ahmed@example.com",
    phone: "01811223344",
    photoUrl: createAvatarDataUri("TA", "#6366f1", "#8b5cf6"),
    submittedAt: "2026-11-29T10:15:00+06:00",
    correctionTypes: ["name", "dob"],
    changes: {
      name: { current: "TANVIR AHMED", requested: "TANVIR AHMED CHOWDHURY" },
      dob: { current: "2001-08-14", requested: "2001-08-19" }
    },
    supportingDocumentType: "NID",
    supportingDocumentFile: "tanvir_nid_scan.jpg",
    adminNote: "",
    reviewedAt: null,
    reviewedBy: null
  },
  {
    referenceId: "COR-2026-391044",
    status: "Pending Review",
    examineeId: "26090047450004",
    examineeName: "NUSRAT JAHAN MIM",
    email: "nusrat.mim@example.com",
    phone: "01999887766",
    photoUrl: createAvatarDataUri("NJ", "#ec4899", "#f43f5e"),
    submittedAt: "2026-11-29T14:40:00+06:00",
    correctionTypes: ["photo"],
    changes: {
      photo: {
        currentUrl: createAvatarDataUri("NJ", "#ec4899", "#f43f5e"),
        newPhotoUrl: createAvatarDataUri("NEW", "#059669", "#10b981"),
        newFileName: "nusrat_passport_photo.jpg",
        newFileSize: 428190
      }
    },
    supportingDocumentType: "Passport",
    supportingDocumentFile: "nusrat_passport_bio.pdf",
    adminNote: "",
    reviewedAt: null,
    reviewedBy: null
  },
  {
    referenceId: "COR-2026-274518",
    status: "Approved",
    examineeId: "26090047450005",
    examineeName: "MAHMUDUL HASAN",
    email: "mahmudul.hasan@example.com",
    phone: "01655443322",
    photoUrl: createAvatarDataUri("MH", "#0284c7", "#0369a1"),
    submittedAt: "2026-11-28T09:20:00+06:00",
    correctionTypes: ["name"],
    changes: {
      name: { current: "MAHMUDUL HASSAN", requested: "MAHMUDUL HASAN" }
    },
    supportingDocumentType: "English Birth Certificate",
    supportingDocumentFile: "mahmudul_birth_cert_en.jpg",
    adminNote: "Verified against English Birth Certificate.",
    reviewedAt: "2026-11-28T16:05:00+06:00",
    reviewedBy: "Chief Controller"
  },
  {
    referenceId: "COR-2026-159023",
    status: "Rejected",
    examineeId: "26090047450006",
    examineeName: "SAJIDUR RAHMAN",
    email: "sajidur.rahman@example.com",
    phone: "01522334455",
    photoUrl: createAvatarDataUri("SR", "#d97706", "#b45309"),
    submittedAt: "2026-11-27T17:50:00+06:00",
    correctionTypes: ["dob"],
    changes: {
      dob: { current: "2002-02-10", requested: "2000-02-10" }
    },
    supportingDocumentType: "English Birth Certificate",
    supportingDocumentFile: "blurry_doc.png",
    adminNote: "Uploaded document is blurry and unreadable. Please submit a clear scan.",
    reviewedAt: "2026-11-28T11:30:00+06:00",
    reviewedBy: "Chief Controller"
  }
];
