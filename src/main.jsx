import { createRoot } from "react-dom/client";
import { ThemeProvider } from "styled-components";

import { App } from "@/App";
import { APP_NAME } from "@/constants/app";
import { Global, theme } from "@/styles/theme";

document.title = APP_NAME;
createRoot(document.getElementById("root")).render(<ThemeProvider theme={theme}><Global /><App /></ThemeProvider>);
