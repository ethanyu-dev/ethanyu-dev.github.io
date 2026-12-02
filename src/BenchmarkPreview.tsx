import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from '@ui-sdk/react/meter'
import './benchmark.css'

const timings = [
  { name: 'JavaScript', milliseconds: 0.995 },
  { name: 'Rust → Wasm', milliseconds: 0.980 },
]
const axis = [0, 0.3, 0.6, 0.9, 1.2]
const axisMax = axis[axis.length - 1]
const precision = { minimumFractionDigits: 3, maximumFractionDigits: 3 }

export default function BenchmarkPreview() {
  return (
    <figure
      className="bench-preview"
      aria-label="预热后每批求和耗时。数据已就绪，汇总值为五个进程各自计时中位数的中位数。"
    >
      <figcaption className="bench-caption">
        <strong>预热后每批求和耗时中位数</strong>
        <span>每批遍历 32,768 个双精度数值 32 次</span>
      </figcaption>
      <div className="bench-plot">
        {timings.map(({ name, milliseconds }) => (
          <Meter
            key={name}
            className="bench-sample"
            min={0}
            max={axisMax}
            value={milliseconds}
            locale="zh-CN"
            format={precision}
            getValueLabel={(_, { formatted }) => `${formatted} 毫秒`}
          >
            <div className="bench-label">
              <MeterLabel>{name}</MeterLabel>
              <MeterValue>{({ text }) => <>{text} <small>ms</small></>}</MeterValue>
            </div>
            <MeterTrack className="bench-track">
              <MeterIndicator className="bench-bar" />
            </MeterTrack>
          </Meter>
        ))}
        <div className="bench-axis" aria-hidden="true">
          {axis.map(tick => (
            <span key={tick} style={{ left: `${tick / axisMax * 100}%` }}>{tick}</span>
          ))}
        </div>
      </div>
      <div className="bench-env">
        <span>5 个进程，各采样 15 批</span>
        <span>Apple M1 Pro · Node.js 24.22.1</span>
      </div>
    </figure>
  )
}
