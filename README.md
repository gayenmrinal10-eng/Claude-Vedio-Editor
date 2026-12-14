# AI Video Editing Studio

```
Claude Vedio Editor/
├── References/         # Inspiration videos (style you want to emulate)
├── Approved Videos/    # Your finished, published edits
├── Editing Style/      # Lab: experiments, drafts, tests
├── Brand Kit/          # Locked identity: brand-kit.md + assets
├── Raw/                # One folder per project (A-roll, B-roll, Audio, Assets)
└── Exports/            # Final renders by platform
```

## Workflow

1. **Study** → Drop reference videos in `References/`
2. **Extract** → Run frame analysis → Write findings to `Brand Kit/brand-kit.md`
3. **Ingest** → Organize new project footage in `Raw/ProjectName/`
4. **Edit** → Follow `Brand Kit/brand-kit.md` rules
5. **Review** → Storyboard dashboard → notes.json → next draft
6. **Approve** → Fold approved changes back into `brand-kit.md`
7. **Export** → Render to `Exports/ProjectName/Platform/`
8. **Archive** → Move final to `Approved Videos/`