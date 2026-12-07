import React, { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { FocusIndicator } from './Input';

const FocusIndicatorContext = createContext<FocusIndicator>('outline');

export type FocusIndicatorProviderProps = {
  focusIndicator: FocusIndicator;
  children: ReactNode;
};

export const FocusIndicatorProvider: React.FC<FocusIndicatorProviderProps> = ({ focusIndicator, children }) => (
  <FocusIndicatorContext.Provider value={focusIndicator}>{children}</FocusIndicatorContext.Provider>
);

export const useFocusIndicator = () => useContext(FocusIndicatorContext);
