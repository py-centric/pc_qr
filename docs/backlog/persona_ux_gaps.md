# pc_qr - Persona UX & Production Readiness Gap Backlog

- **Layer / Bucket**: `layer1_core_platform` (`L1_core_platform`)
- **Routing Tier**: `proprietary` | **External Model**: `openai/gpt-6.2-sol-fast` (`ses_da2ab98b0ffelvThIy60FA1IFR`)
- **Baseline**: `pc audit` compliant=`False` | tests passed=`True`

## ENG-PC_QR-001: Resolve gitleaks historical commit findings (owner scrub + token rotation) [P0] [BLOCKED]

- **Priority**: `P0` | **Size**: `2 SP` | **Labels**: `client`, `dev`, `ai:human-only`
- **Location**: `.git:history`
- **Description**: gitleaks flagged findings in repository history or legacy artifacts; automated agents must not rewrite shared git history.
- **Rationale**: GL-02 requires zero secret exposure and owner-controlled token rotation.
- **Acceptance Criteria**:
  - Owner reviews flagged commits and rotates any live credentials.
  - Owner runs git history scrub or records verified .gitleaksignore.
- **Tea Verification Snippet**:
  ```tea
  GET /health -> 200
  ```

## ENG-PC_QR-002: Make the web SDK installable [P1] [OPEN]

- **Priority**: `P1` | **Size**: `3 SP` | **Labels**: `AI`, `ai:autonomous`
- **Location**: `web/package.json:15`
- **Description**: The release contract invokes npm run build, but the SDK has no build script and its public exports point to dist files.
- **Rationale**: A public-sector SCM evaluator needs an installable artifact to verify delivery through the internal registry.
- **Acceptance Criteria**:
  - The configured build emits the JavaScript and declarations declared in package exports.
  - CI packs the SDK and verifies that a clean React 19 consumer can import and type-check it.
- **Tea Verification Snippet**:
  ```tea
  EXEC task ci -> 0
  ```

## ENG-PC_QR-003: Resolve the secret-scan release blocker [P1] [OPEN]

- **Priority**: `P1` | **Size**: `3 SP` | **Labels**: `AI`, `ai:autonomous`
- **Location**: `Taskfile.yml:44`
- **Description**: The supplied full audit fails static:gitleaks, while the local audit task does not run a secret scan. The baseline does not identify the matching rule or file.
- **Rationale**: SCM and enterprise security reviewers need a clean, reproducible audit before release approval.
- **Acceptance Criteria**:
  - Identify the failing rule and location without copying matched values into logs or tickets.
  - Resolve the finding and make the same secret-scan check available through the local audit task.
  - The full audit reports static:gitleaks passing.
- **Tea Verification Snippet**:
  ```tea
  EXEC task audit -> 0
  ```

## ENG-PC_QR-004: Handle signature verifier failures [P1] [OPEN]

- **Priority**: `P1` | **Size**: `2 SP` | **Labels**: `AI`, `ai:autonomous`
- **Location**: `web/src/core/qrPayload.ts:227`
- **Description**: Both parsers let exceptions from the caller-supplied signature verifier escape the documented Result API.
- **Rationale**: An enterprise integrator needs a predictable rejection when its trust provider fails so the scanner can recover.
- **Acceptance Criteria**:
  - Web and Flutter return a typed failure when the verifier throws, without exposing exception details.
  - Tests cover verifier success, rejection, and exceptions on both platforms.
- **Tea Verification Snippet**:
  ```tea
  EXEC task test:fast -> 0
  ```

## ENG-PC_QR-005: Release camera resources on exit [P1] [OPEN]

- **Priority**: `P1` | **Size**: `3 SP` | **Labels**: `AI`, `ai:autonomous`
- **Location**: `web/src/components/QrScanner.tsx:107`
- **Description**: A web camera request can resolve after unmount and start polling. Flutter disposal cancels the scan subscription but never stops the scanner port.
- **Rationale**: On budget Android devices, leaving the scan screen should free the camera and avoid background battery use.
- **Acceptance Criteria**:
  - Leaving the scanner during camera startup or active scanning releases the stream or stops the scanner port.
  - Regression tests confirm that pending scan work cannot emit callbacks after disposal.
- **Tea Verification Snippet**:
  ```tea
  EXEC task test:fast -> 0
  ```

## UX-PC_QR-001: Make manual QR errors recoverable [P2] [OPEN]

- **Priority**: `P2` | **Size**: `3 SP` | **Labels**: `AI`, `ai:autonomous`
- **Location**: `web/src/components/QrScanner.tsx:148`
- **Description**: Both scanners clear manual input after submission and leave parse-error feedback to the host app.
- **Rationale**: A first-time user who falls back to manual entry after camera denial needs to know whether to correct the pasted code or get a fresh one.
- **Acceptance Criteria**:
  - Malformed or expired manual entries stay editable and show an accessible, actionable message.
  - At 390px wide, users can correct and resubmit a code with the camera denied and no network connection.
- **Tea Verification Snippet**:
  ```tea
  EXEC task test:fast -> 0
  ```
