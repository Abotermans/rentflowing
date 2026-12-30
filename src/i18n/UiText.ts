import { createContext, useContext } from "react";
import { getTranslation, type TranslationKey } from "./translations";

// Shared controls also render outside the portfolio (auth, portals, tests).
export const UiText = createContext((key: TranslationKey) => getTranslation("en", key));
export const useUiText = () => useContext(UiText);
