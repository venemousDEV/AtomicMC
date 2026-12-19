import { useEffect } from "react";
import { LazyMotion, MotionConfig, domMax } from "motion/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Faq } from "./components/Faq";
import { FeatureStory } from "./components/FeatureStory";
import { FinalCta } from "./components/FinalCta";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { ScenarioPicker } from "./components/ScenarioPicker";
import { Steps } from "./components/Steps";
import { TrustStrip } from "./components/TrustStrip";

export default function App() {
  // A late web-font swap can change section heights after ScrollTrigger has
  // measured them, so re-measure once the fonts are ready.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active) ScrollTrigger.refresh();
    };
    if (document.fonts?.status === "loaded") refresh();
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
          <ScenarioPicker />
          <FeatureStory />
          <Steps />
          <TrustStrip />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
      </MotionConfig>
    </LazyMotion>
  );
}
