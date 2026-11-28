'use client';
import { createContext, useContext } from 'react';

// The academy whose branded page the visitor is on (set by app/academy/[academySlug]/layout.js).
// null everywhere else, so shared pages (login, register) can tell "inside an academy" from "plain FitForce".
const AcademyContext = createContext(null);

export const AcademyProvider = AcademyContext.Provider;

export function useAcademy() {
    return useContext(AcademyContext);
}
