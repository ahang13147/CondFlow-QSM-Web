# CondFlow QSM Web

**Abdominal quantitative susceptibility mapping from multi-echo MRI**

CondFlow QSM reconstructs a whole-abdomen susceptibility map from paired magnitude and phase NIfTI volumes. Use the online workstation or desktop app to review acquisition parameters, choose a model, and produce a three-dimensional `qsm.nii` in the original image space. Susceptibility is reported in parts per million (ppm). The workstation is intended for research use.

**[Open the project site](https://ahang13147.github.io/CondFlow-QSM-Web/)** · **[Sign in to the workstation](https://desktop-vgno2o1-1.tail9508d8.ts.net/login)** · **[Download desktop](https://github.com/ahang13147/CondFlow-QSM-Web/releases/tag/desktop-v2.1.0)** · **[简体中文](README.zh-CN.md)**

[Online quick start](#quick-start) · [Desktop reconstruction](#desktop-reconstruction) · [Desktop or online](#desktop-or-online) · [Input and scan parameters](#input-and-scan-parameters) · [Demo](#demo) · [Reconstruction method](#reconstruction-method) · [Measured runtime](#measured-runtime) · [Troubleshooting](#troubleshooting)

![Workstation screen showing magnitude, phase and acquisition metadata upload, reconstruction model selection, and a matched-window phantom preview.](docs/workbench.png)

## Quick start

1. **Sign in.** Use the account issued by the research team. The workstation shows the current account and provides navigation to reconstruction, results, and the guide. [Workstation sign-in](https://desktop-vgno2o1-1.tail9508d8.ts.net/login)
2. **Start a reconstruction.** Optionally enter a study code as the task name. Place the magnitude volume, phase volume and scan metadata from the same acquisition in the corresponding upload slots. You can keep the hospital’s filenames.
3. **Review acquisition parameters.** Import a MATLAB MAT or Philips SIN file. If the workstation asks for clarification, check the original field name, value and unit beside its suggested interpretation. Complete the missing fields and download the normalized `params.mat` if you want to reuse it for this acquisition.
4. **Select a model.** Choose **R1 Distilled** for faster reconstruction or **D48 Teacher** for the multi-step flow-matching result. To keep the final QSM available after temporary files are cleared, select the option to retain it before starting the task.
5. **Open the result.** The task details show upload, queue, preprocessing, inversion and completion. Once the task reaches the server queue, you can close the browser and return later. Open the task in your results and download `qsm.nii`. In ITK-SNAP, load the original magnitude image and add the QSM as an overlay to compare anatomy in the same space.

The results page shows the tasks for your account. Temporary images and intermediate files are normally cleared after about 24 hours. The retention option keeps the final QSM available until you delete the task. Deleting a task removes its record and any saved result.

## Desktop reconstruction

[Download the desktop apps](https://github.com/ahang13147/CondFlow-QSM-Web/releases/tag/desktop-v2.1.0) from GitHub Releases. Use your web workstation account in any edition.

| Edition | Initial download | Open after extraction |
| --- | ---: | --- |
| [Windows x64 Lite](https://github.com/ahang13147/CondFlow-QSM-Web/releases/download/desktop-v2.1.0/CondFlow-QSM-Windows-x64-Lite.zip) | 49.2 MB | Double-click `CondFlow QSM.exe`. Use Microsoft Edge WebView2 and a compatible NVIDIA GPU and driver for CUDA 12.8. This edition includes RTX 50 series support. |
| [Linux x64 Lite](https://github.com/ahang13147/CondFlow-QSM-Web/releases/download/desktop-v2.1.0/CondFlow-QSM-Linux-x64-Lite.tar.gz) | 49.4 MB | Run `./condflow-qsm` from the extracted folder in a graphical Linux session. Use a compatible NVIDIA GPU and driver for CUDA 12.8. |
| [macOS Apple Silicon Lite](https://github.com/ahang13147/CondFlow-QSM-Web/releases/download/desktop-v2.1.0/CondFlow-QSM-macOS-AppleSilicon-Lite.zip) | 45.9 MB | Open `CondFlow QSM.app` in Finder. This is a CPU preview for Apple Silicon, with native Mac validation pending. |
| [Windows x64 Full](https://github.com/ahang13147/CondFlow-QSM-Web/releases/tag/desktop-v2.1.0) | 4.01 GB in 15 parts | Run the helper to download, verify and merge the parts. Open `CondFlow QSM.exe` after merging and extracting. Both models and the CUDA 12.4 runtime are included. For RTX 50 series, choose Windows Lite. |

1. **Prepare the app.** Extract the whole folder for Lite. For Windows Full, save [the download and merge helper](https://github.com/ahang13147/CondFlow-QSM-Web/releases/download/desktop-v2.1.0/Join-CondFlow-QSM-Full.cmd) to a folder with about 14 GB of free space. Double-click it to download the 15 parts, verify them and assemble the ZIP. If interrupted, run the helper again. Extract the verified ZIP before opening the app.
2. **Open the app and sign in.** The Lite editions install their compute dependencies on first launch. The NVIDIA runtime on Windows and Linux can require several gigabytes. When you first run a model, Lite downloads about **344 MB** of shared segmentation weights plus **194 MB** for R1 or **83 MB** for D48.
3. **Choose the inputs.** Use **Load phantom** for the bundled example, or select magnitude and phase NIfTIs from the same scan and import its MAT or Philips SIN file. Review the echo times, geometry and phase convention.
4. **Add to the queue.** Choose R1 or D48 and a destination folder, then select **Add to queue**. The input form clears after submission and keeps your selected model and destination. Add another scan while reconstruction runs.
5. **Import a batch.** Choose **Batch import**, then select a folder. Use one subfolder per scan with `mag.nii`, `phase.nii` and `params.mat`, or group files by a common prefix in a single folder, for example `A_mag.nii`, `A_phase.nii` and `A_params.mat`. Review the files and parameters shown before selecting which scans to queue. Use **Review as single scan** to resolve an incomplete group.
6. **Track progress and open results.** The **Queue** page shows the live stage, elapsed time and estimated time left when enough timing data is available. Keep the application open and the input files in place while jobs run. Open each `qsm.nii` from **Queue** or **My results**. Susceptibility is in ppm on the input image grid.

All desktop editions verify the account online. The desktop app processes images and saves the output on your computer.

## Desktop or online

| | Desktop app | Online workstation |
| --- | --- | --- |
| Setup and hardware | Requires local storage and compute resources. Windows and Linux use a compatible NVIDIA GPU. The Apple Silicon preview uses the CPU. | Opens in a browser and runs on the lab GPU. The user's computer can be a standard office machine. |
| Image handling | Magnitude, phase and QSM stay on your computer. | The input is uploaded to the lab service. The task and saved output are available through your account. |
| Waiting time | The app runs queued scans one at a time and shows stage timing. The app must stay open to run the queue. Runtime depends on the local hardware and scan. | Time includes upload, the server queue and reconstruction. After the task enters the queue, you can close the browser and return later. |
| Network and storage | Account checks and initial Lite downloads need a connection. You manage local storage, the GPU driver and updates. | Submission and retrieval require a connection to the workstation. Temporary files are normally cleared about 24 hours after reconstruction, and the retention option keeps the final QSM available. |

## Input and scan parameters

| Upload slot | Format | Requirements |
|---|---|---|
| Magnitude | `.nii` or `.nii.gz` | One 4D volume with spatial axes first and echoes on the fourth axis. |
| Phase | `.nii` or `.nii.gz` | The corresponding 4D wrapped phase volume. Match the magnitude grid, NIfTI affine and echo order. Convert vendor-coded integers to radians or degrees using the scanner calibration. |
| Scan metadata | MATLAB `.mat` or Philips `.sin` | Pair by acquisition time and echo sequence. Match the number of echo times to the fourth dimension of both volumes. |

The workflow expects **axial abdominal data with 3–32 ascending, approximately equally spaced echo times**. The third spatial axis is the slice axis. Use voxel sizes from the final NIfTI in millimetres. Both in-plane dimensions must be at least 64, and the non-fat-suppressed water–fat workflow requires both to be even.

| Parameter | Meaning and units |
|---|---|
| `TE_ms` | Echo times in milliseconds. The form can also interpret `TE_s` or `TE` with `TE_unit`. |
| `voxel_size_mm` | Voxel sizes in millimetres, in the final NIfTI i, j, k axis order. |
| `zprjs` | Unit vector of the main magnetic field (B₀) in the final NIfTI voxel axes. Check it after changing orientation or voxel order. |
| `center_frequency_Hz` or `B0_T` | Scanner centre frequency in hertz or field strength in tesla. |
| `phase_unit`, `phase_sign` | Use `rad` or `deg`. Use +1 if phase increases with TE for a positive frequency shift, and −1 for the opposite convention. |
| `fat_suppressed` | Use 0 for a non-fat-suppressed water–fat acquisition, and 1 for a fat-suppressed acquisition using the water-only model. |

**MAT import.** The online workstation accepts common small protocol fields from MAT v4, v5-family and v7.3 files. For example, if `EchoTime` contains `[0.0022, 0.0035, 0.0048, 0.0061]`, choosing seconds in the review window fills **2.2, 3.5, 4.8, 6.1 ms**. You can adjust the suggested field mapping and edit the values before submission. [Hospital-style MAT example](hospital_example.mat) · [Standard MAT example](params_example.mat)

**Philips SIN import.** The form reads the echo times, voxel sizes and reconstruction matrix. Review those against the exported NIfTI after any separate reconstruction or resampling. Confirm the B₀ vector, frequency or field strength, phase units and sign, and fat suppression setting before submission. [Four-echo SIN example](philips_example.sin)

## Demo

### Reconstruct a four-echo phantom

Download the three files for the same **192 × 192 × 80 phantom** with **2 mm isotropic voxels**. Sign in to the workstation and place each file in its corresponding upload slot. The accompanying MAT file contains the acquisition parameters for this specific phantom. In the desktop app, **Load phantom** selects the bundled example.

| Input | Download |
|---|---|
| Magnitude | [mag.nii.gz](https://desktop-vgno2o1-1.tail9508d8.ts.net/example-input/mag.nii.gz) |
| Phase | [phase.nii.gz](https://desktop-vgno2o1-1.tail9508d8.ts.net/example-input/phase.nii.gz) |
| Matched acquisition metadata | [params.mat](https://desktop-vgno2o1-1.tail9508d8.ts.net/example-input/params.mat) |

### Compare precomputed results

A separate 40-slice digital phantom shows the D48 and R1 outputs side by side. The browser slider synchronizes the slices and applies the same susceptibility range of **−0.30 to +0.50 ppm** to both. For offline viewing, open the two NIfTI volumes in ITK-SNAP and set matching window levels. [Interactive slice comparison](https://ahang13147.github.io/CondFlow-QSM-Web/#viewer) · [Download D48 result](https://ahang13147.github.io/CondFlow-QSM-Web/teacher_demo.nii.gz) · [Download R1 result](https://ahang13147.github.io/CondFlow-QSM-Web/student_demo.nii.gz)

## Reconstruction method

1. **Signal fitting.** The workstation segments anatomy from the first-echo magnitude image and builds a complex signal from the magnitude and phase data. It estimates the field with a water-only or water–fat signal model according to the fat suppression setting.
2. **Local field estimation.** It removes the background field inside the tissue mask and applies directional artifact processing near the liver dome.
3. **Susceptibility inversion.** The Fourier-domain dipole relation is **b(k) = D(k) · χ(k)**. Here, **k** is spatial frequency, **b** is the normalized local field, **χ** is susceptibility, and **D** is the field-direction-dependent dipole kernel. The kernel is close to zero in some directions, where direct division amplifies field noise.

| Model | Inversion |
|---|---|
| **D48 Teacher** | Performs multi-step conditional flow matching and blends four offset sliding-window grids to reduce seams. |
| **R1 Distilled** | Learns from the teacher outputs and applies one prediction and one residual correction. |

Known susceptibility in digital phantoms provides a reference for quantitative evaluation. On real abdominal scans, inspect anatomical boundaries and low-contrast structures alongside the original magnitude image. Comparing D48 and R1 on the same scan shows the differences between the two reconstructions.

## Measured runtime

Task details report server processing time. Upload and queue time add to the total wait. Preprocessing includes segmentation, field fitting and background field removal. R1 accelerates dipole inversion, and total processing time depends on the matrix, echo count and scan type.

| Example measured on one RTX 5090 | R1 full processing | D48 full processing |
|---|---:|---:|
| 192 × 192 × 80, 2 mm isotropic, four-echo digital phantom | 98.5 s | — |
| 240 × 240 × 40, six-echo abdominal acquisition | 324.7 s | 382.4 s |

For the six-echo case, preprocessing and inversion took 314.3 s and 10.3 s for R1, and 307.7 s and 74.7 s for D48, respectively.

<details>
<summary>Historical inversion and local workstation measurements</summary>

| Volume dimensions | Voxel size (mm) | R1 inversion | D48 inversion |
|---|---|---:|---:|
| 240 × 240 × 40 | 1.458 × 1.458 × 2.50 | 1.62 s | 85.73 s |
| 480 × 480 × 40 | 0.729 × 0.729 × 2.50 | 6.26 s | 310.81 s |

These historical measurements start from the prepared local field and were collected using a dual RTX A6000 setup. Across historical whole-abdomen scans, field initialization, fitting and background removal took a median of 4.3 min for 240 × 240 × 40 volumes (36 cases, interquartile range 3.5–6.1 min) and 15.7 min for 480 × 480 × 40 volumes (13 cases, interquartile range 14.6–17.6 min). Segmentation and inversion are measured separately.

On a local RTX 4070 Ti SUPER, a 240 × 240 × 40 six-echo non-fat-suppressed case took 3 min 24 s (R1) and 6 min 28 s (D48) for full processing. The [desktop instructions](#desktop-reconstruction) cover the current distribution.

</details>

## Troubleshooting

| What you see | What to check |
|---|---|
| Echo count mismatch | Match the TE array to the fourth dimension of both NIfTIs. Use the metadata for the exact acquisition. |
| Grid or spacing mismatch | Check the NIfTI affines and voxel sizes. Enter metadata in the final i, j, k axis order after any reorientation. |
| Phase range or unit warning | Check the scanner export and phase convention. Convert integer-coded phase using the scanner scaling and select the correct unit and sign. |
| The task is present but the download is unavailable | Open the task details to check whether it is still processing or its temporary files have expired. |
| Sign-in fails | Confirm you are using the research team’s workstation credentials. Contact the team for access or account help. |

## Repository layout

| Item | Purpose |
|---|---|
| `index.html`, `zh-CN.html` | Public project site and interactive phantom comparison. |
| `workstation.html` | Reconstruction and results interface served by the workstation backend. |
| `hospital_example.mat`, `params_example.mat`, `philips_example.sin` | Example acquisition metadata formats for reference when preparing a scan. |
| `teacher_demo.nii.gz`, `student_demo.nii.gz` | Precomputed susceptibility maps for the 40-slice demo. |
