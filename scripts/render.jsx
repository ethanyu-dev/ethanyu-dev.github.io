import { renderToString } from "react-dom/server";
import App from "../src/App";
import Article from "../src/Article";

export function renderPage(path) {
  return renderToString(<App path={path} Reader={Article} />);
}
