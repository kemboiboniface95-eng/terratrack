/// <reference types="vite/client" />

declare const process: {
  env: {
    GOOGLE_MAPS_PLATFORM_KEY?: string;
    [key: string]: string | undefined;
  };
};
