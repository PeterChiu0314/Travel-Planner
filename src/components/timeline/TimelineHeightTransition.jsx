import { cloneElement, Component, createRef } from "react";

const expansionEasing = "cubic-bezier(.2, .75, .25, 1)";
const heightAnimationId = "timeline-height-transition";

export default class TimelineHeightTransition extends Component {
  card = createRef();
  observedCard = null;
  expansion = null;
  settledHeight = 0;
  settledWidth = 0;

  componentDidMount() {
    this.observer = new ResizeObserver(this.observeHeight);
    this.observeCard();
    const bounds = this.card.current.getBoundingClientRect();
    this.settledHeight = bounds.height;
    this.settledWidth = bounds.width;
  }

  getSnapshotBeforeUpdate() {
    return this.card.current.getBoundingClientRect().height;
  }

  componentDidUpdate(previousProps, previousState, previousHeight) {
    const cardChanged = this.observedCard !== this.card.current;
    this.observeCard();
    if (!cardChanged && this.props.observeContentResize === false && previousProps.state === this.props.state) return;
    const effect = this.expansion?.effect;
    if (effect) effect.target = null;
    const bounds = this.card.current.getBoundingClientRect();
    const resized = Math.abs(bounds.width - this.settledWidth) >= 1;
    if (effect && !cardChanged) effect.target = this.card.current;
    const enteringEditor = this.props.state === "editing" && previousProps.state !== "editing";
    if (!cardChanged && !resized && this.expansion && Math.abs(bounds.height - this.settledHeight) < 1) return;
    this.animateHeight(previousHeight, bounds, enteringEditor);
  }

  componentWillUnmount() {
    this.observer.disconnect();
    this.cancelExpansion();
  }

  observeCard() {
    if (this.observedCard === this.card.current) return;
    this.observer.disconnect();
    this.observedCard = this.card.current;
    this.observer.observe(this.observedCard, { box: "border-box" });
  }

  observeHeight = () => {
    const bounds = this.card.current.getBoundingClientRect();
    if (this.expansion && Math.abs(bounds.width - this.settledWidth) < 1) return;
    if (this.props.observeContentResize === false) {
      this.settledHeight = bounds.height;
      this.settledWidth = bounds.width;
      return;
    }
    this.animateHeight(this.settledHeight, bounds);
  };

  cancelExpansion() {
    if (!this.expansion) return;
    this.expansion.onfinish = null;
    this.expansion.cancel();
    this.expansion = null;
  }

  animateHeight(previousHeight, { height: nextHeight, width }, enteringEditor = false) {
    this.cancelExpansion();
    const widthChanged = Math.abs(width - this.settledWidth) >= 1;
    this.settledWidth = width;
    this.settledHeight = nextHeight;
    if (!this.props.allowEmptyHeight && (previousHeight < 1 || nextHeight < 1)) return;
    if (!enteringEditor && Math.abs(previousHeight - nextHeight) < 1) return;
    const card = this.card.current;
    if ((widthChanged && !enteringEditor) || card.closest('[data-dnd-preview="active"]') ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        card.querySelector("[data-timeline-page-turning]") ||
        card.getAnimations({ subtree: true }).some(animation =>
          animation.id === heightAnimationId && animation.playState === "running")) return;

    // Animate the layout height so the following cards move with the details.
    // The extra space outside the clip keeps the transport connectors visible.
    this.expansion = card.animate([
      { height: previousHeight + "px", opacity: enteringEditor ? 0.75 : 1, clipPath: "inset(-6px -2px)", alignContent: "start" },
      { height: nextHeight + "px", opacity: 1, clipPath: "inset(-6px -2px)", alignContent: "start" },
    ], {
      id: heightAnimationId,
      duration: nextHeight >= previousHeight ? 240 : 190,
      easing: expansionEasing,
    });
    this.expansion.onfinish = () => {
      this.expansion = null;
      this.observeHeight();
    };
  }

  render() {
    return cloneElement(this.props.children, { ref: this.card });
  }
}
