import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "styled-components";

import { App } from "@/App";
import { APP_NAME } from "@/constants/app";
import { Global, theme } from "@/styles/theme";

document.title = APP_NAME;
const AnimalMotionVisibility = () => {
    useEffect(() => {
        const root = document.documentElement;
        const handleVisibility = () => root.toggleAttribute("data-animal-motion-paused", document.hidden);
        handleVisibility();
        document.addEventListener("visibilitychange", handleVisibility);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibility);
            root.removeAttribute("data-animal-motion-paused");
        };
    }, []);
    return null;
};

createRoot(document.getElementById("root")).render(<ThemeProvider theme={theme}><Global /><AnimalMotionVisibility /><App /></ThemeProvider>);
