import { additionalFilesPreview, savedFilePanes } from '../previewPaneOrder';

describe('additional files of a saved workflow', () => {
  it('restores the tab names and order that were submitted', () => {
    const panes = [
      { name: 'driver', preview_name: 'driver.sh', content: 'd', order: 0 },
      { name: 'a.job', preview_name: 'Job', content: 'A', order: 1 },
      { name: 'helper', preview_name: 'helper', content: 'H', order: -1 },
    ];
    const info = additionalFilesPreview(panes);
    expect(Object.keys(info)).toEqual(['a.job', 'helper']);
    const saved = { 'a.job': { content: 'A', ...info['a.job'] }, helper: { content: 'H', ...info.helper } };
    expect(savedFilePanes(saved)).toEqual(panes.slice(1));
  });

  it('hides the .drona/ files of workflows saved without preview info', () => {
    expect(savedFilePanes({ 'a.job': 'A', '.drona/drona_start_cpu_monitor': 'M' }).map((p) => [p.name, p.order, p.content]))
      .toEqual([['a.job', 0, 'A'], ['.drona/drona_start_cpu_monitor', -1, 'M']]);
  });
});
