import { lazy, Suspense, useEffect } from "react";
import { LazyMotion, MotionConfig, domMax } from "motion/react";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { ScenarioPicker } from "./components/ScenarioPicker";

// Everything below the first screen lives in its own chunk. React fetches
// each section as soon as the page renders, and the browser parses it
// separately from the small startup bundle. Each section has its own
// Suspense boundary so one still-loading chunk never hides the others.
const LightweightBand = lazy(() =>
  import("./components/LightweightBand").then((module) => ({
    default: module.LightweightBand,
  })),
);
const FeatureStory = lazy(() =>
  import("./components/FeatureStory").then((module) => ({
    default: module.FeatureStory,
  })),
);
const CrashDoctorPlayground = lazy(() =>
  import("./components/CrashDoctorPlayground").then((module) => ({
    default: module.CrashDoctorPlayground,
  })),
);
const AlsoInside = lazy(() =>
  import("./components/AlsoInside").then((module) => ({
    default: module.AlsoInside,
  })),
);
const Steps = lazy(() =>
  import("./components/Steps").then((module) => ({ default: module.Steps })),
);
const TrustStrip = lazy(() =>
  import("./components/TrustStrip").then((module) => ({
    default: module.TrustStrip,
  })),
);
const WhatsNew = lazy(() =>
  import("./components/WhatsNew").then((module) => ({
    default: module.WhatsNew,
  })),
);
const Faq = lazy(() =>
  import("./components/Faq").then((module) => ({ default: module.Faq })),
);
const LoopBand = lazy(() =>
  import("./components/LoopBand").then((module) => ({
    default: module.LoopBand,
  })),
);
const DownloadTrust = lazy(() =>
  import("./components/DownloadTrust").then((module) => ({
    default: module.DownloadTrust,
  })),
);
const FinalCta = lazy(() =>
  import("./components/FinalCta").then((module) => ({
    default: module.FinalCta,
  })),
);
const Footer = lazy(() =>
  import("./components/Footer").then((module) => ({ default: module.Footer })),
);

export default function App() {
  // A late web-font swap can change section heights after ScrollTrigger has
  // measured them, so re-measure once the fonts are ready. GSAP is imported
  // here on demand so its ScrollTrigger helper stays out of the first chunk.
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const { ScrollTrigger } = await import("gsap/ScrollTrigger");
      if (active) ScrollTrigger.refresh();
    };
    if (document.fonts?.status === "loaded") void refresh();
    else void document.fonts?.ready.then(refresh);
    return () => {
      active = false;
    };
  }, []);

  return (
    // LazyMotion keeps the animation features in one chunk; strict makes sure
    // every component uses the lightweight `m.*` primitives.
    <LazyMotion features={domMax} strict>
      {/* reducedMotion="user" drops transforms automatically for visitors who
          ask their system for less motion. */}
      <MotionConfig reducedMotion="user">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <div id="top" />
        <Header />
        <main id="main">
          <Hero />
          <Suspense fallback={null}>
            <LightweightBand />
          </Suspense>
          <ScenarioPicker />
          <Suspense fallback={null}>
            <FeatureStory />
          </Suspense>
          <Suspense fallback={null}>
            <CrashDoctorPlayground />
          </Suspense>
          <Suspense fallback={null}>
            <AlsoInside />
          </Suspense>
          <Suspense fallback={null}>
            <Steps />
          </Suspense>
          <Suspense fallback={null}>
            <TrustStrip />
          </Suspense>
          <Suspense fallback={null}>
            <WhatsNew />
          </Suspense>
          <Suspense fallback={null}>
            <Faq />
          </Suspense>
          <Suspense fallback={null}>
            <LoopBand />
          </Suspense>
          <Suspense fallback={null}>
            <DownloadTrust />
          </Suspense>
          <Suspense fallback={null}>
            <FinalCta />
          </Suspense>
        </main>
        <Suspense fallback={null}>
          <Footer />
        </Suspense>
      </MotionConfig>
    </LazyMotion>
  );
}
