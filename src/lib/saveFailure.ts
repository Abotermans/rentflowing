// Supabase RPC errors can be plain objects, not Error instances. Never display
// their raw database details or assume a lost response means a failed write.
export function saveFailure(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (message === "staleOrLocked" || code === "40001") return "stale";
  if (code === "55P03" || code === "40P01") return "busy";
  if (code === "57014") return "timeout";
  if (code === "42501" || message === "forbidden") return "forbidden";
  if (code === "23514" && message === "This lease period overlaps an existing charges reconciliation")
    return "overlap";
  if (code === "23505" || message === "duplicate") return "duplicate";
  return "unknown";
}

export type SaveFailure = ReturnType<typeof saveFailure>;

export function loanSaveMessage(failure: SaveFailure, fr: boolean) {
  switch (failure) {
    case "stale":
      return fr
        ? "Cet emprunt a changé ou ne peut plus être modifié. Rechargez-le pour consulter la dernière version."
        : "This loan has changed or can no longer be edited. Reload it to see the latest version.";
    case "busy":
      return fr
        ? "Une autre opération est en cours sur cet emprunt. Réessayez dans quelques instants."
        : "Another update to this loan is in progress. Try again in a moment.";
    case "timeout":
      return fr
        ? "Le délai de sauvegarde a expiré. Vérifiez l’emprunt avant de réessayer."
        : "Saving timed out. Check the loan before trying again.";
    case "forbidden":
      return fr ? "Vous ne pouvez pas modifier cet emprunt." : "You don’t have permission to edit this loan.";
    case "duplicate":
      return fr ? "Référence déjà utilisée" : "Reference already in use";
    default:
      return fr
        ? "Enregistrement non confirmé. Vérifiez votre connexion et l’emprunt avant de réessayer."
        : "Could not save or confirm the change. Check your connection and the loan before retrying.";
  }
}
