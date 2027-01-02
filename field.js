import { universe } from './space.js';
self.onmessage = ({
  data: {
    samples,
    density
  }
}) => {
  const model = universe(samples, density);
  self.postMessage(model, [model.data.buffer]);
};
