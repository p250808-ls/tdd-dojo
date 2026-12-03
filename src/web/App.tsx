import { ExerciseList } from "./pages/ExerciseList.js";
import { ExercisePage } from "./pages/ExercisePage.js";
import { ReviewPage } from "./pages/ReviewPage.js";
import { useProgress } from "./useProgress.js";
import { hrefFor, useRoute } from "./useRoute.js";

export function App() {
  const route = useRoute();
  const [progress, update] = useProgress();
  return (
    <>
      <header className="topbar">
        <a href={hrefFor({ page: "list" })} className="brand">
          TDD 道場
        </a>
        <span className="tagline">拆需求、寫測試、指揮 AI</span>
      </header>
      <main>
        {route.page === "list" && <ExerciseList progress={progress} />}
        {route.page === "exercise" && <ExercisePage key={route.id} id={route.id} progress={progress} update={update} />}
        {route.page === "review" && <ReviewPage key={route.id} id={route.id} progress={progress} update={update} />}
      </main>
    </>
  );
}
