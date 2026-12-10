// English messages of the web base. Screens add their own keys next to these.
export const en = {
  common: {
    loading: "Loading…",
    retry: "Retry",
    messages: {
      connectionFailed: "Could not reach the server. Check your connection and try again.",
      offline: "You are offline. The data will load when the connection is back.",
      unknownError: "Something went wrong.",
    },
  },
  errors: {
    UNAUTHORIZED: "Please sign in again.",
    FORBIDDEN: "You do not have permission for this.",
    NOT_FOUND: "Not found.",
    CONFLICT: "This was changed in the meantime.",
    VALIDATION_ERROR: "Check the input.",
    SERVICE_UNAVAILABLE: "The service is unavailable. Try again later.",
    INTERNAL_SERVER_ERROR: "Something went wrong on the server.",
  },
  home: {
    title: "Welcome",
    lead: "Your app is running. Its screens and features are added here as you build it.",
  },
  notFound: {
    title: "Page not found",
    back: "Back to the start page",
  },
};

export type Messages = typeof en;
