import React, { createContext, useContext } from 'react';

const SmartGuideTriggerContext = createContext<() => void>(() => {});

export const SmartGuideTriggerProvider: React.FC<{
  onOpen: () => void;
  children: React.ReactNode;
}> = ({ onOpen, children }) => (
  <SmartGuideTriggerContext.Provider value={onOpen}>
    {children}
  </SmartGuideTriggerContext.Provider>
);

export const useSmartGuideTrigger = (): (() => void) => useContext(SmartGuideTriggerContext);
