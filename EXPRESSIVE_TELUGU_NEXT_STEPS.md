# Expressive Telugu R&D — Next Steps

1. **Human Listening Evaluation (Immediate):**
   Listen side-by-side to:
   - Baseline: [baseline_spring_f5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/baseline_spring_f5.wav)
   - Experimental: [experimental_spring_f5.wav](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/experiments/expressive_telugu/outputs/experimental_spring_f5.wav)
   Evaluate question intonation on `నువ్వు ఎక్కడికి పోతున్నావు?`, conversational transition into `నేను ఇక్కడికి వెళ్లి వస్తా.`, and voice identity consistency with `Krupakar Voice`.

2. **Immediate Zero-Model-Change Production Recommendation:**
   - **Record & Activate a Conversational Telugu Reference:** In `Krupakar Voice`, record a 8–11s Telugu reference clip that naturally includes a question and a conversational response (e.g. varied pitch, natural pauses, not flat reading) and set it as the active recording when generating Telugu scripts. Avoid using `english_ref_7e.wav` for Telugu jobs.

3. **Future Phase 2 R&D (If `SPRING_F5` Still Sounds Like Read Speech):**
   - Benchmark **IndicF5** and **Indic Parler-TTS** in an isolated offline harness on the same conversational Telugu test script.
   - Measure perceptual naturalness, CPU latency on 16 GB Intel Mac, and speaker consistency before considering any model replacement.
